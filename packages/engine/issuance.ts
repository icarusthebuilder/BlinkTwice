import { Transaction } from '@solana/web3.js'
import type { Connection, Keypair } from '@solana/web3.js'
import { receiptMemoInstruction, verifyCommitment } from './commitment-proof'
import type { CommitmentProof } from './commitment-proof'
import type { Ledger } from './ledger'
import { journalTransaction, signedJob } from './transaction-journal'
import type { SignedJob } from './transaction-journal'
import { mainnetGenesis } from './clusters'
import { now } from './market'

type IssuanceRpc = Pick<
  Connection,
  | 'getGenesisHash'
  | 'getParsedTransaction'
  | 'getBlockHeight'
  | 'getLatestBlockhash'
  | 'sendRawTransaction'
  | 'confirmTransaction'
>

export type IssuanceStore = Pick<
  Ledger,
  'awaitingIssuance' | 'confirm' | 'rejectIssuance' | 'noteIssuance'
> & {
  expireUnsigned(id: string): void
}

export class ReceiptIssuer {
  constructor(
    private readonly ledger: Ledger,
    private readonly rpc: IssuanceRpc,
    private readonly publisher: Keypair,
    private readonly clock: () => number = now,
    private readonly records: IssuanceStore = ledger,
  ) {}

  async advance(id: string, referenceTime: number, preparedAt?: number): Promise<void> {
    if (!this.records.awaitingIssuance(id)) return
    const deadline = referenceTime + 600
    try {
      const job = await this.prepare(id, deadline)
      if (!job) return
      const lookup = () =>
        verifyCommitment(this.rpc, this.publisher.publicKey.toBase58(), {
          id,
          referenceTime,
          preparedAt,
          signature: job.signature,
        })
      const proof = await lookup()
      if (proof.status !== 'unavailable' || proof.reason !== 'not_found') {
        this.record(id, job.signature, proof)
        return
      }
      if (
        this.clock() >= deadline ||
        (await this.rpc.getBlockHeight('finalized')) > job.lastHeight
      ) {
        this.records.noteIssuance(id, 'awaiting_archival_proof')
        return
      }
      if (!this.records.awaitingIssuance(id)) return
      if (this.clock() >= deadline) {
        this.records.noteIssuance(id, 'awaiting_archival_proof')
        return
      }
      const wire = Buffer.from(job.wire, 'base64')
      await this.rpc.sendRawTransaction(wire, { maxRetries: 0 })
      await this.rpc.confirmTransaction(
        {
          signature: job.signature,
          blockhash: Transaction.from(wire).recentBlockhash!,
          lastValidBlockHeight: job.lastHeight,
        },
        'finalized',
      )
      this.record(id, job.signature, await lookup())
    } catch {
      this.records.noteIssuance(id, 'awaiting_reconciliation')
    }
  }

  private async prepare(id: string, deadline: number): Promise<SignedJob | undefined> {
    const key = 'anchor/' + id
    const existing = signedJob(this.ledger, key)
    if (existing) return existing
    if (this.clock() >= deadline) {
      // A competing process may have journaled a transaction since the first read.
      return this.ledger.atomic(() => {
        const saved = signedJob(this.ledger, key)
        if (!saved) this.records.expireUnsigned(id)
        return saved
      })
    }
    if ((await this.rpc.getGenesisHash()) !== mainnetGenesis) {
      this.records.noteIssuance(id, 'wrong_cluster')
      return
    }
    const block = await this.rpc.getLatestBlockhash('finalized')
    return this.ledger.atomic(() => {
      const saved = signedJob(this.ledger, key)
      if (saved || !this.records.awaitingIssuance(id)) return saved
      if (this.clock() >= deadline) {
        this.records.expireUnsigned(id)
        return
      }
      return journalTransaction(this.ledger, key, this.publisher, block, [
        receiptMemoInstruction(id),
      ])
    })
  }

  private record(id: string, signature: string, proof: CommitmentProof): void {
    if (proof.status === 'verified') this.records.confirm(id, proof.time, signature)
    else if (proof.status === 'mismatch')
      this.records.rejectIssuance(id, proof.reason, signature, proof.time)
    else this.records.noteIssuance(id, proof.reason)
  }
}
