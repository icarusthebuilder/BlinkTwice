import { recordRatingEvent } from './feed-events'
import type { Ledger } from '../ledger'
import type { Horizon } from '../domain'
import type { Chains } from '../chain'
import { PayoutReconciliation } from '../settlement'
import { readReceipt } from './issued-receipt'
import { replayRating } from './rating-store'
import { readDecision } from './eligibility'
import { replayTracking } from './tracking'
import { scoreHorizon } from './scoring'

function closeIfSettled(ledger: Ledger, id: string): void {
  ledger.db
    .prepare(
      "UPDATE issued_ratings SET status='settled' WHERE id=? AND status='open' AND NOT EXISTS (SELECT 1 FROM rating_horizons WHERE id=? AND (resolved=0 OR locked>0))",
    )
    .run(id, id)
}

function recordOutcome(ledger: Ledger, id: string, horizon: Horizon): void {
  ledger.atomic(() => {
    const db = ledger.db
    const row = db
      .prepare('SELECT resolved FROM rating_horizons WHERE id=? AND horizon=?')
      .get(id, horizon)
    if (row?.resolved !== 0) return
    const receipt = readReceipt(ledger, id)
    const analyst = replayRating(db, receipt.rating)
    const input = readDecision(db, receipt.scan).decisions.find(
      (r) => r.input.pool === receipt.pool && !r.reason,
    )?.input
    if (input?.gtScore == null) throw Error('Missing committed benchmark')
    const result = replayTracking(db, id).results.find((r) => r.horizon === horizon)!
    const wallets = db
      .prepare('SELECT wallet FROM rating_claims WHERE id=? ORDER BY wallet')
      .all(id)
    const score = scoreHorizon(
      { probabilities: { 6: analyst.rating.p6h, 24: analyst.rating.p24h }, gtScore: input.gtScore },
      result,
      wallets.length,
    )
    const body = JSON.stringify({ result, score, claimantCount: wallets.length })
    const resolved = result.outcome !== 'unresolved'
    const share = score.entitlement.perClaimantMicros
    const locked = resolved ? share * wallets.length : receipt.stakeMicrosPerHorizon
    db.prepare(
      'UPDATE rating_horizons SET resolved=?,result=?,locked=? WHERE id=? AND horizon=?',
    ).run(Number(resolved), body, locked, id, horizon)
    if (resolved)
      recordRatingEvent(db, 'rating.resolved', id + '/' + horizon, {
        id,
        horizon,
        y: result.outcome === 'collapse' ? 1 : 0,
        brierAgent: score.agentBrier!,
        brierBaseline: score.benchmarkBrier!,
      })
    if (resolved && !locked) closeIfSettled(ledger, id)
    if (share > 0) {
      const insert = db.prepare(
        'INSERT INTO rating_payments(id,horizon,wallet,amount) VALUES(?,?,?,?)',
      )
      for (const { wallet } of wallets) insert.run(id, horizon, wallet, share)
    }
  })
}

export async function settleHorizon(
  ledger: Ledger,
  id: string,
  horizon: Horizon,
  pay: Chains['pay'],
): Promise<void> {
  recordOutcome(ledger, id, horizon)
  const db = ledger.db
  const pending = db
    .prepare(
      'SELECT wallet,amount FROM rating_payments WHERE id=? AND horizon=? AND signature IS NULL',
    )
    .all(id, horizon)
  for (const { wallet, amount } of pending) {
    try {
      const signature = await pay(id + '/' + horizon, String(wallet), Number(amount))
      ledger.atomic(() => {
        const paid = db
          .prepare(
            'UPDATE rating_payments SET signature=?,reason=NULL WHERE id=? AND horizon=? AND wallet=? AND signature IS NULL',
          )
          .run(signature, id, horizon, wallet)
        if (paid.changes) {
          db.prepare('UPDATE rating_horizons SET locked=locked-? WHERE id=? AND horizon=?').run(
            amount,
            id,
            horizon,
          )
          recordRatingEvent(db, 'payout.sent', [id, horizon, wallet].join('/'), {
            id,
            horizon,
            wallet: String(wallet),
            amountMicros: Number(amount),
            signature,
          })
        }
        closeIfSettled(ledger, id)
      })
    } catch (error) {
      const reason =
        error instanceof PayoutReconciliation ? error.message : 'devnet_payment_pending'
      db.prepare(
        'UPDATE rating_payments SET reason=? WHERE id=? AND horizon=? AND wallet=? AND signature IS NULL',
      ).run(reason, id, horizon, wallet)
    }
  }
}
