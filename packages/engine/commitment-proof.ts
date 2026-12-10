import { PublicKey, TransactionInstruction } from '@solana/web3.js'
import type { Connection } from '@solana/web3.js'
import { mainnetGenesis } from './clusters'

export const memoProgram = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

export function receiptMemo(id: string): string {
  return 'receipts:v1:' + id
}

export function receiptMemoInstruction(id: string): TransactionInstruction {
  return new TransactionInstruction({
    keys: [],
    programId: memoProgram,
    data: Buffer.from(receiptMemo(id)),
  })
}

export interface Commitment {
  id: string
  signature: string
  preparedAt?: number
  referenceTime: number
  start?: number | null
}

export interface CommitmentVerifier {
  verify(commitment: Commitment): Promise<CommitmentProof>
}

export type CommitmentProof =
  | { status: 'verified'; time: number }
  | { status: 'mismatch'; reason: string; time: number | null }
  | {
      status: 'unavailable'
      reason: 'wrong_cluster' | 'rpc_unavailable' | 'not_found' | 'missing_metadata'
    }

export async function verifyCommitment(
  rpc: Pick<Connection, 'getGenesisHash' | 'getParsedTransaction'>,
  publisher: string,
  commitment: Commitment,
): Promise<CommitmentProof> {
  try {
    if ((await rpc.getGenesisHash()) !== mainnetGenesis)
      return { status: 'unavailable', reason: 'wrong_cluster' }
    const tx = await rpc.getParsedTransaction(commitment.signature, {
      commitment: 'finalized',
      maxSupportedTransactionVersion: 0,
    })
    if (!tx) return { status: 'unavailable', reason: 'not_found' }
    if (tx.transaction.signatures[0] !== commitment.signature)
      return { status: 'unavailable', reason: 'rpc_unavailable' }
    const time = tx.blockTime ?? null
    if (!tx.meta) return { status: 'unavailable', reason: 'missing_metadata' }
    if (tx.meta.err) return { status: 'mismatch', reason: 'transaction_failed', time }
    if (time === null) return { status: 'unavailable', reason: 'missing_metadata' }
    const { accountKeys, instructions } = tx.transaction.message
    if (!accountKeys.some((key) => key.signer && key.pubkey.toBase58() === publisher))
      return { status: 'mismatch', reason: 'wrong_signer', time }
    if (
      !instructions.some(
        (ix) =>
          ix.programId.equals(memoProgram) &&
          'parsed' in ix &&
          ix.parsed === receiptMemo(commitment.id),
      )
    )
      return { status: 'mismatch', reason: 'wrong_memo', time }
    if (time < commitment.referenceTime + 300 || time >= commitment.referenceTime + 600)
      return { status: 'mismatch', reason: 'outside_reference_window', time }
    if (commitment.preparedAt !== undefined && time < commitment.preparedAt)
      return { status: 'mismatch', reason: 'before_preparation', time }
    if (commitment.start !== undefined && time !== commitment.start)
      return { status: 'mismatch', reason: 'start_mismatch', time }
    return { status: 'verified', time }
  } catch {
    return { status: 'unavailable', reason: 'rpc_unavailable' }
  }
}
