import { createHash } from 'node:crypto'
import {
  PublicKey,
  SystemProgram,
  SystemInstruction,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'
import type { Connection, Keypair } from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { memoProgram } from './commitment-proof'
import { PayoutReconciliation } from './settlement'
import { signedJob, journalTransaction } from './transaction-journal'
import type { Ledger } from './ledger'

export const usdc = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
type PayoutRpc = Pick<
  Connection,
  | 'getTransaction'
  | 'getSignaturesForAddress'
  | 'getAccountInfo'
  | 'getBlockHeight'
  | 'sendRawTransaction'
  | 'getMinimumBalanceForRentExemption'
  | 'getLatestBlockhash'
>

async function payoutTerms(payer: PublicKey, id: string, wallet: string, amount: number) {
  const recipient = new PublicKey(wallet)
  const job = 'payout/' + id + '/' + wallet
  const seed = createHash('sha256').update(job).digest('hex').slice(0, 32)
  const marker = await PublicKey.createWithSeed(payer, seed, SystemProgram.programId)
  const destination = getAssociatedTokenAddressSync(usdc, recipient)
  const source = getAssociatedTokenAddressSync(usdc, payer)
  return {
    job,
    marker,
    payer,
    instructions: (lamports: number) => [
      SystemProgram.createAccountWithSeed({
        fromPubkey: payer,
        basePubkey: payer,
        newAccountPubkey: marker,
        seed,
        space: 0,
        lamports,
        programId: SystemProgram.programId,
      }),
      createAssociatedTokenAccountIdempotentInstruction(payer, destination, recipient, usdc),
      createTransferCheckedInstruction(source, usdc, destination, payer, amount, 6),
      new TransactionInstruction({
        programId: memoProgram,
        keys: [],
        data: Buffer.from('receipts:payout:' + id),
      }),
    ],
  }
}
type Terms = Awaited<ReturnType<typeof payoutTerms>>

function matchesPayment(tx: Transaction, terms: Terms): boolean {
  try {
    if (!tx.feePayer?.equals(terms.payer) || tx.instructions.length !== 4 || !tx.verifySignatures())
      return false
    const { lamports } = SystemInstruction.decodeCreateWithSeed(tx.instructions[0])
    const expected = new Transaction({
      feePayer: terms.payer,
      recentBlockhash: tx.recentBlockhash,
    }).add(...terms.instructions(lamports))
    return expected.serializeMessage().equals(tx.serializeMessage())
  } catch {
    return false
  }
}

async function finalizedPayment(rpc: PayoutRpc, signature: string, terms: Terms): Promise<boolean> {
  const result = await rpc.getTransaction(signature, {
    commitment: 'finalized',
    maxSupportedTransactionVersion: 0,
  })
  if (!result || result.meta?.err) return false
  if (!result.meta) throw new PayoutReconciliation('missing_transaction_metadata')
  const { message, signatures } = result.transaction
  if (
    signatures[0] !== signature ||
    message.version !== 'legacy' ||
    !matchesPayment(Transaction.populate(message, signatures), terms)
  )
    return false
  return true
}

async function recoverMarker(
  ledger: Ledger,
  rpc: PayoutRpc,
  terms: Terms,
  current?: string,
): Promise<string> {
  const prior = ledger.db.prepare('SELECT signature FROM payout_history WHERE job=?').all(terms.job)
  const known = new Set(prior.map((row) => String(row.signature)))
  if (current) known.add(current)
  for (const signature of known) if (await finalizedPayment(rpc, signature, terms)) return signature
  // A legacy worker may have replaced its only journal row before observing finality.
  const history = await rpc.getSignaturesForAddress(terms.marker, { limit: 100 }, 'finalized')
  for (const { signature, err } of history) {
    if (!err && !known.has(signature) && (await finalizedPayment(rpc, signature, terms)))
      return signature
  }
  throw new PayoutReconciliation('marker_history_unverified')
}

export async function payDevnetClaim(
  ledger: Ledger,
  rpc: PayoutRpc,
  treasury: Keypair,
  id: string,
  wallet: string,
  amount: number,
): Promise<string> {
  const terms = await payoutTerms(treasury.publicKey, id, wallet, amount)
  let current = signedJob(ledger, terms.job)
  if (current && !matchesPayment(Transaction.from(Buffer.from(current.wire, 'base64')), terms))
    throw new PayoutReconciliation('journal_terms_mismatch')
  if (await rpc.getAccountInfo(terms.marker, 'finalized'))
    return recoverMarker(ledger, rpc, terms, current?.signature)
  if (current && (await finalizedPayment(rpc, current.signature, terms))) return current.signature
  if (!current || (await rpc.getBlockHeight('finalized')) > current.lastHeight) {
    const expired = current?.signature
    const rent = await rpc.getMinimumBalanceForRentExemption(0)
    const block = await rpc.getLatestBlockhash('finalized')
    current = ledger.atomic(() => {
      if (expired) {
        ledger.db
          .prepare('INSERT OR IGNORE INTO payout_history VALUES(?,?)')
          .run(terms.job, expired)
        ledger.db.prepare('DELETE FROM txjobs WHERE job=? AND signature=?').run(terms.job, expired)
      }
      return journalTransaction(ledger, terms.job, treasury, block, terms.instructions(rent))
    })
  }
  await rpc.sendRawTransaction(Buffer.from(current.wire, 'base64'), { maxRetries: 3 })
  if (await finalizedPayment(rpc, current.signature, terms)) return current.signature
  throw new PayoutReconciliation('awaiting_devnet_finality')
}
