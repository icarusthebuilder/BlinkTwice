import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Keypair } from '@solana/web3.js'
import { AccountLayout, AccountState, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { Ledger } from '@receipts/engine/ledger'
import { mainnetGenesis, devnetGenesis } from '@receipts/engine/clusters'
import { usdc } from '@receipts/engine/payout'
import { checkCluster } from '@receipts/engine/preflight-chain'
import { readLiveReserve } from '@receipts/engine/preflight-reserve'

const wallet = Keypair.generate().publicKey
function testRpc(genesis: string, balance = 5000) {
  const data = Buffer.alloc(AccountLayout.span)
  AccountLayout.encode(
    {
      owner: wallet,
      mint: usdc,
      amount: 1000000n,
      delegateOption: 0,
      delegate: wallet,
      state: AccountState.Initialized,
      isNativeOption: 0,
      isNative: 0n,
      delegatedAmount: 0n,
      closeAuthorityOption: 0,
      closeAuthority: wallet,
    },
    data,
  )
  return {
    getGenesisHash: async () => genesis,
    getLatestBlockhash: async () => ({ blockhash: wallet.toBase58(), lastValidBlockHeight: 30 }),
    getBalance: async () => balance,
    getFeeForMessage: async () => ({ context: { slot: 3 }, value: 5000 }),
    getAccountInfo: async () => ({ data, owner: TOKEN_PROGRAM_ID, executable: false, lamports: 1 }),
  }
}

test('read-only probes pass with one memo fee and exactly one unallocated stake', async () => {
  const main = await checkCluster(
    'mainnet-beta',
    undefined,
    () => testRpc(mainnetGenesis),
    () => wallet,
  )
  const dev = await checkCluster(
    'devnet',
    0,
    () => testRpc(devnetGenesis),
    () => wallet,
  )
  assert.equal(main.length + dev.length, 7)
  assert.ok([...main, ...dev].every((check) => check.status === 'pass'))
})

test('reports insufficient publisher SOL, empty devnet SOL, and an already reserved stake', async () => {
  const main = await checkCluster(
    'mainnet-beta',
    0,
    () => testRpc(mainnetGenesis, 4999),
    () => wallet,
  )
  const dev = await checkCluster(
    'devnet',
    1,
    () => testRpc(devnetGenesis, 0),
    () => wallet,
  )
  assert.equal(main.at(-1)?.status, 'fail')
  assert.deepEqual(
    dev.slice(-2).map((check) => check.status),
    ['fail', 'fail'],
  )
})

test('wrong cluster suppresses funding reads and signer failures redact their causes', async () => {
  let reads = 0
  const rpc = { ...testRpc(devnetGenesis), getBalance: async () => ++reads }
  const checks = await checkCluster(
    'devnet',
    0,
    () => ({ ...rpc, getGenesisHash: async () => mainnetGenesis }),
    () => wallet,
  )
  assert.deepEqual(
    checks.map((check) => check.status),
    ['pass', 'fail', 'unverified', 'unverified'],
  )
  const invalid = await checkCluster(
    'devnet',
    0,
    () => rpc,
    () => {
      throw Error('private-fixture-value')
    },
  )
  assert.deepEqual(
    invalid.map((check) => check.status),
    ['fail', 'pass', 'unverified', 'unverified'],
  )
  assert.doesNotMatch(JSON.stringify(invalid), /private-fixture-value/)
  assert.equal(reads, 0)
})

test('treasury checks distinguish missing token account, unreadable reserve and RPC failure', async () => {
  const rpc = testRpc(devnetGenesis)
  const missing = await checkCluster(
    'devnet',
    0,
    () => ({ ...rpc, getAccountInfo: async () => null }),
    () => wallet,
  )
  assert.equal(missing.at(-1)?.status, 'fail')
  const unknown = await checkCluster(
    'devnet',
    undefined,
    () => rpc,
    () => wallet,
  )
  assert.equal(unknown.at(-1)?.status, 'unverified')
  const offline = await checkCluster(
    'devnet',
    0,
    () => ({
      ...rpc,
      getBalance: async () => {
        throw Error('private-rpc-detail')
      },
    }),
    () => wallet,
  )
  assert.deepEqual(
    offline.slice(-2).map((check) => check.status),
    ['unverified', 'pass'],
  )
  assert.doesNotMatch(JSON.stringify(offline), /private-rpc-detail/)
})

test('reserve inspection leaves absent and populated ledgers intact and rejects invalid storage', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'receipts-preflight-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'ledger.sqlite')
  assert.equal(readLiveReserve(path), 0)
  assert.equal(existsSync(path), false)
  const ledger = new Ledger(path)
  try {
    ledger.db.exec(
      "INSERT INTO receipts(id,mint,body,reserve,closed) VALUES ('a','a','{}',11,0),('b','b','{}',19,1)",
    )
    const rows = () => ledger.db.prepare('SELECT * FROM receipts ORDER BY id').all()
    const before = rows()
    assert.equal(readLiveReserve(path), 11)
    assert.deepEqual(rows(), before)
  } finally {
    ledger.db.close()
  }
  const damaged = join(directory, 'invalid.sqlite')
  writeFileSync(damaged, 'invalid')
  assert.throws(() => readLiveReserve(damaged))
})
