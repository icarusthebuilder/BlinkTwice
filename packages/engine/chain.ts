import { liveConnection } from './live-config'
import { workerSigner } from './worker-signer'
import { payDevnetClaim, usdc } from './payout'
import { signedJob, journalTransaction } from './transaction-journal'
import { ratingIssuanceStore } from './v2/issued-receipt'
import { ReceiptIssuer } from './issuance'
import { receiptMemoInstruction, verifyCommitment } from './commitment-proof'
import type { Commitment, CommitmentProof } from './commitment-proof'
import { Connection, Keypair, Transaction, TransactionInstruction } from '@solana/web3.js'
import { getAssociatedTokenAddressSync, getAccount } from '@solana/spl-token'
import type { Ledger } from './ledger'
import { mainnetGenesis, devnetGenesis } from './clusters'

export class Chains {
  readonly main = liveConnection('mainnet-beta')
  readonly dev = liveConnection('devnet')
  readonly publisher = workerSigner('mainnet-beta')
  private readonly treasury = workerSigner('devnet')
  private readonly account = getAssociatedTokenAddressSync(usdc, this.treasury.publicKey)
  readonly ratingIssuer: ReceiptIssuer
  readonly issuer: ReceiptIssuer
  constructor(private readonly ledger: Ledger) {
    this.ratingIssuer = new ReceiptIssuer(
      ledger,
      this.main,
      this.publisher,
      undefined,
      ratingIssuanceStore(ledger),
    )
    this.issuer = new ReceiptIssuer(ledger, this.main, this.publisher)
  }
  async check(): Promise<void> {
    const [main, dev] = await Promise.all([this.main.getGenesisHash(), this.dev.getGenesisHash()])
    if (main !== mainnetGenesis || dev !== devnetGenesis) throw Error('Solana RPC cluster mismatch')
  }
  async balance(): Promise<number> {
    return Number((await getAccount(this.dev, this.account, 'finalized')).amount)
  }
  async commit(id: string): Promise<{ signature: string; time: number }> {
    return this.send('anchor/' + id, this.main, this.publisher, [receiptMemoInstruction(id)])
  }
  async pay(id: string, wallet: string, amount: number): Promise<string> {
    return payDevnetClaim(this.ledger, this.dev, this.treasury, id, wallet, amount)
  }
  private async send(
    job: string,
    rpc: Connection,
    payer: Keypair,
    instructions: TransactionInstruction[],
  ): Promise<{ signature: string; time: number }> {
    let row = signedJob(this.ledger, job)
    if (!row) {
      const block = await rpc.getLatestBlockhash('finalized')
      row = journalTransaction(this.ledger, job, payer, block, instructions)
    }
    const signature = row.signature
    const lookup = () =>
      rpc.getTransaction(signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 })
    let confirmed = await lookup()
    if (!confirmed) {
      if ((await rpc.getBlockHeight('finalized')) > row.lastHeight)
        throw Error('Expired signed transaction requires archival reconciliation')
      await rpc.sendRawTransaction(Buffer.from(row.wire, 'base64'), { maxRetries: 3 })
      const tx = Transaction.from(Buffer.from(row.wire, 'base64'))
      await rpc.confirmTransaction(
        {
          signature,
          blockhash: tx.recentBlockhash!,
          lastValidBlockHeight: row.lastHeight,
        },
        'finalized',
      )
      confirmed = await lookup()
    }
    if (!confirmed?.meta || confirmed.meta.err || !confirmed.blockTime)
      throw Error('Transaction lacks successful finality')
    return { signature, time: confirmed.blockTime }
  }
  verify(commitment: Commitment): Promise<CommitmentProof> {
    return verifyCommitment(this.main, this.publisher.publicKey.toBase58(), commitment)
  }
}
