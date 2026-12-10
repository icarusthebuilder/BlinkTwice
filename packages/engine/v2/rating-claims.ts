import type { Ledger } from '../ledger'
import { validClaim } from '../claims'
import { readReceipt } from './issued-receipt'

type ClaimResult =
  | 'BAD_SIGNATURE'
  | 'UNKNOWN_RATING'
  | 'CLAIM_WINDOW_CLOSED'
  | 'ALREADY_CLAIMED'
  | 'DAILY_LIMIT'
  | 'ACCEPTED'

export function acceptClaim(
  ledger: Ledger,
  id: string,
  wallet: string,
  signature: string,
  clock: () => number,
): ClaimResult {
  if (!validClaim(id, wallet, signature)) return 'BAD_SIGNATURE'
  return ledger.atomic(() => {
    const db = ledger.db
    const row = db.prepare('SELECT start,status FROM issued_ratings WHERE id=?').get(id)
    if (!row) return 'UNKNOWN_RATING'
    const receipt = readReceipt(ledger, id)
    const at = clock()
    if (
      row.status !== 'open' ||
      row.start === null ||
      at < Number(row.start) ||
      at >= Number(row.start) + receipt.claimSeconds
    )
      return 'CLAIM_WINDOW_CLOSED'
    if (db.prepare('SELECT 1 FROM rating_claims WHERE id=? AND wallet=?').get(id, wallet))
      return 'ALREADY_CLAIMED'
    const day = Math.floor(at / 86400) * 86400
    const count = db
      .prepare('SELECT COUNT(*) AS n FROM rating_claims WHERE wallet=? AND at>=? AND at<?')
      .get(wallet, day, day + 86400)
    if (Number(count?.n) >= receipt.dailyClaimLimit) return 'DAILY_LIMIT'
    db.prepare('INSERT INTO rating_claims VALUES(?,?,?,?)').run(id, wallet, at, signature)
    return 'ACCEPTED'
  })
}
