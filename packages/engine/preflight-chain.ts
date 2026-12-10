import { Transaction } from '@solana/web3.js'
import type { Connection, PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddressSync, unpackAccount } from '@solana/spl-token'
import { issuanceVersion, liveConnection } from './live-config'
import { workerSigner } from './worker-signer'
import { mainnetGenesis, devnetGenesis } from './clusters'
import { receiptMemoInstruction } from './commitment-proof'
import { usdc } from './payout'
import { methodology } from './v2/methodology'
import { rules } from './methodology'
import { readLiveReserve } from './preflight-reserve'
import { check } from './readiness'
import type { ReadinessCheck } from './readiness'

type Cluster = 'mainnet-beta' | 'devnet'
type ReadRpc = Pick<
  Connection,
  'getGenesisHash' | 'getBalance' | 'getLatestBlockhash' | 'getFeeForMessage' | 'getAccountInfo'
>

async function mainnetFunding(rpc: ReadRpc, payer: PublicKey): Promise<ReadinessCheck> {
  const { blockhash } = await rpc.getLatestBlockhash()
  const message = new Transaction({ feePayer: payer, recentBlockhash: blockhash })
    .add(receiptMemoInstruction('0'.repeat(64)))
    .compileMessage()
  const [{ value: fee }, balance] = await Promise.all([
    rpc.getFeeForMessage(message),
    rpc.getBalance(payer),
  ])
  if (fee === null)
    return check('Mainnet memo fee', 'unverified', 'RPC returned no fee quote. Retry.')
  return check(
    'Mainnet memo fee',
    balance >= fee ? 'pass' : 'fail',
    balance +
      ' lamports available, ' +
      fee +
      ' required for one memo.' +
      (balance < fee ? ' Fund the publisher.' : ''),
  )
}

async function usdcCapacity(
  rpc: ReadRpc,
  treasury: PublicKey,
  reserve?: number,
): Promise<ReadinessCheck> {
  const address = getAssociatedTokenAddressSync(usdc, treasury)
  const info = await rpc.getAccountInfo(address)
  if (!info)
    return check(
      'Devnet USDC capacity',
      'fail',
      'Create and fund the treasury USDC associated token account.',
    )
  const account = unpackAccount(address, info)
  if (
    !account.isInitialized ||
    account.isFrozen ||
    !account.owner.equals(treasury) ||
    !account.mint.equals(usdc)
  )
    return check(
      'Devnet USDC capacity',
      'fail',
      'Check treasury account ownership, mint and transfer status.',
    )
  if (reserve === undefined)
    return check(
      'Devnet USDC capacity',
      'unverified',
      'Restore ledger access to calculate free USDC.',
    )
  const free = account.amount - BigInt(reserve)
  const required =
    issuanceVersion() === '2' ? 2 * methodology.stakeMicrosPerHorizon : rules.reserveMicros
  const funded = free >= BigInt(required)
  return check(
    'Devnet USDC capacity',
    funded ? 'pass' : 'fail',
    free +
      ' micro-USDC available after reservations, ' +
      required +
      ' required.' +
      (funded ? '' : ' Fund the devnet treasury.'),
  )
}

async function probeBalance(
  name: string,
  probe: () => Promise<ReadinessCheck>,
): Promise<ReadinessCheck> {
  try {
    return await probe()
  } catch {
    return check(name, 'unverified', 'Check RPC access and account configuration, then retry.')
  }
}

export async function checkCluster(
  cluster: Cluster,
  reserve?: number,
  connect: (cluster: Cluster) => ReadRpc = liveConnection,
  publicKey: (cluster: Cluster) => PublicKey = (network) => workerSigner(network).publicKey,
): Promise<ReadinessCheck[]> {
  const mainnet = cluster === 'mainnet-beta'
  const checks: ReadinessCheck[] = []
  const variable = mainnet ? 'MAINNET_KEYPAIR_PATH' : 'DEVNET_KEYPAIR_PATH'
  let wallet: PublicKey | undefined
  try {
    wallet = publicKey(cluster)
    checks.push(check(variable, 'pass', 'Valid local signer.'))
  } catch {
    const detail = mainnet
      ? 'Configure a readable keypair matching MAINNET_PUBLISHER_PUBLIC_KEY.'
      : 'Configure a readable, valid keypair file.'
    checks.push(check(variable, 'fail', detail))
  }

  let verifiedRpc: ReadRpc | undefined
  try {
    const rpc = connect(cluster)
    const matches = (await rpc.getGenesisHash()) === (mainnet ? mainnetGenesis : devnetGenesis)
    if (matches) verifiedRpc = rpc
    checks.push(
      check(
        cluster,
        matches ? 'pass' : 'fail',
        matches ? 'Genesis hash verified.' : 'Configure an RPC on the correct cluster.',
      ),
    )
  } catch {
    checks.push(check(cluster, 'unverified', 'Check the configured RPC and retry.'))
  }

  if (!verifiedRpc || !wallet) {
    const names = mainnet ? ['Mainnet memo fee'] : ['Devnet SOL', 'Devnet USDC capacity']
    return checks.concat(
      names.map((name) => check(name, 'unverified', 'Requires verified cluster and signer.')),
    )
  }
  const rpc = verifiedRpc
  const payer = wallet
  if (mainnet) checks.push(await probeBalance('Mainnet memo fee', () => mainnetFunding(rpc, payer)))
  else {
    checks.push(
      await probeBalance('Devnet SOL', async () => {
        const balance = await rpc.getBalance(payer)
        return check(
          'Devnet SOL',
          balance > 0 ? 'pass' : 'fail',
          balance +
            ' lamports. ' +
            (balance > 0
              ? 'Future payout fees and rent vary.'
              : 'Fund the treasury with devnet SOL.'),
        )
      }),
    )
    checks.push(await probeBalance('Devnet USDC capacity', () => usdcCapacity(rpc, payer, reserve)))
  }
  return checks
}

export async function checkFunding(): Promise<ReadinessCheck[]> {
  let reserve: number | undefined
  let ledger: ReadinessCheck
  try {
    reserve = readLiveReserve()
    ledger = check('Live ledger', 'pass', reserve + ' micro-USDC reserved.')
  } catch {
    ledger = check('Live ledger', 'unverified', 'Restore read access to the existing live ledger.')
  }
  const [main, dev] = await Promise.all([
    checkCluster('mainnet-beta'),
    checkCluster('devnet', reserve),
  ])
  return [ledger, ...main, ...dev]
}
