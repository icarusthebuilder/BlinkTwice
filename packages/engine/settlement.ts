import type { Entry } from './domain'
import type { Ledger } from './ledger'

import type { SettlementSummary } from '@receipts/contracts/scorecard'
export type { SettlementSummary } from '@receipts/contracts/scorecard'

export class PayoutReconciliation extends Error {}

function ready(entry: Entry): boolean {
  return [6, 24].every((horizon) => entry.results.some((result) => result.horizon === horizon))
}

function payoutShare(entry: Entry): number | null {
  if (
    !ready(entry) ||
    !entry.claims ||
    !entry.results.some((r) => r.horizon === 24 && r.match === 'loss')
  )
    return null
  return Math.floor(entry.receipt.reserve / entry.claims)
}

export function settlementSummary(ledger: Ledger, entry: Entry): SettlementSummary {
  const closed =
    ledger.db.prepare('SELECT closed FROM receipts WHERE id=?').get(entry.id)?.closed === 1
  const note = ledger.db
    .prepare('SELECT reason FROM payout_notes WHERE id=? ORDER BY wallet LIMIT 1')
    .get(entry.id)
  const share = payoutShare(entry)
  let status: SettlementSummary['status'] = 'awaiting_outcomes'
  if (closed && entry.start === null) status = 'ineligible'
  else if (closed) status = share === null ? 'no_payout' : 'paid'
  else if (note) status = 'reconciliation'
  else if (ready(entry)) status = 'pending'
  return {
    status,
    simulated: entry.receipt.mode === 'demo',
    claimantCount: entry.claims,
    confirmedPaymentCount: entry.receipt.mode === 'demo' ? 0 : entry.payments.length,
    shareMicroUsdc: share,
    reason: note ? String(note.reason) : null,
  }
}

export async function settle(
  ledger: Ledger,
  entry: Entry,
  pay: (id: string, wallet: string, amount: number) => Promise<string>,
): Promise<void> {
  if (
    !ready(entry) ||
    ledger.db.prepare('SELECT closed FROM receipts WHERE id=?').get(entry.id)?.closed !== 0
  )
    return
  const share = payoutShare(entry)
  if (share !== null) {
    const unpaid = ledger.db
      .prepare(
        `SELECT c.wallet FROM claims c LEFT JOIN payments p USING(id,wallet)
      WHERE c.id=? AND p.wallet IS NULL ORDER BY c.wallet`,
      )
      .all(entry.id)
    for (const claimant of unpaid) {
      const wallet = String(claimant.wallet)
      let signature: string
      try {
        signature = await pay(entry.id, wallet, share)
      } catch (error) {
        const reason =
          error instanceof PayoutReconciliation ? error.message : 'devnet_payment_pending'
        ledger.db
          .prepare('INSERT OR REPLACE INTO payout_notes VALUES(?,?,?)')
          .run(entry.id, wallet, reason)
        continue
      }
      ledger.atomic(() => {
        ledger.db
          .prepare('INSERT OR IGNORE INTO payments VALUES(?,?,?,?)')
          .run(entry.id, wallet, share, signature)
        ledger.db.prepare('DELETE FROM payout_notes WHERE id=? AND wallet=?').run(entry.id, wallet)
      })
    }
  }
  ledger.db
    .prepare(
      `UPDATE receipts SET closed=1 WHERE id=? AND
    (? IS NULL OR NOT EXISTS (SELECT 1 FROM claims c LEFT JOIN payments p USING(id,wallet)
    WHERE c.id=receipts.id AND p.wallet IS NULL))`,
    )
    .run(entry.id, share)
}
