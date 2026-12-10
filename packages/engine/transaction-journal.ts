import { Transaction } from '@solana/web3.js'
import type {
  BlockhashWithExpiryBlockHeight,
  Keypair,
  TransactionInstruction,
} from '@solana/web3.js'
import bs58 from 'bs58'
import type { Ledger } from './ledger'

export interface SignedJob {
  wire: string
  signature: string
  lastHeight: number
}

export function signedJob(ledger: Ledger, job: string): SignedJob | undefined {
  const row = ledger.db
    .prepare('SELECT wire,signature,last_height FROM txjobs WHERE job=?')
    .get(job)
  if (row)
    return {
      wire: String(row.wire),
      signature: String(row.signature),
      lastHeight: Number(row.last_height),
    }
}

export function journalTransaction(
  ledger: Ledger,
  job: string,
  payer: Keypair,
  block: BlockhashWithExpiryBlockHeight,
  instructions: TransactionInstruction[],
): SignedJob {
  const tx = new Transaction({ feePayer: payer.publicKey, ...block }).add(...instructions)
  tx.sign(payer)
  ledger.db
    .prepare('INSERT OR IGNORE INTO txjobs(job,wire,signature,last_height) VALUES(?,?,?,?)')
    .run(
      job,
      tx.serialize().toString('base64'),
      bs58.encode(tx.signature!),
      block.lastValidBlockHeight,
    )
  return signedJob(ledger, job)!
}
