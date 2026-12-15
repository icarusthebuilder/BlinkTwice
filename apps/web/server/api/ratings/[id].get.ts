import { readRatingState } from '../../rating-state'
import type { RatingDetail } from '@receipts/contracts/rating-api'
import { readReceipt } from '@receipts/engine/v2/issued-receipt'
import { ratingSummary } from '@receipts/engine/v2/rating-summary'
import { methodology } from '@receipts/engine/v2/methodology'
import { replayRating } from '@receipts/engine/v2/rating-store'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts
  const db = ledger.db
  const id = getRouterParam(event, 'id')!
  const row = readRatingState(db, id)
  if (!row) return json({ error: 'UNKNOWN_RATING' }, 404)
  const receipt = readReceipt(ledger, id)
  const horizons = db
    .prepare('SELECT horizon,result,locked FROM rating_horizons WHERE id=? ORDER BY horizon')
    .all(id)
  return json({
    id,
    mode,
    receipt,
    token: ratingSummary(db, id).token,
    ...row,
    claimDeadline: row.start === null ? null : Number(row.start) + receipt.claimSeconds,
    analyst: replayRating(db, receipt.rating),
    coverageRule: methodology.coverage,
    horizons: horizons.map((h) => ({
      horizon: h.horizon as RatingDetail['horizons'][number]['horizon'],
      lockedMicros: Number(h.locked),
      settlement: h.result ? JSON.parse(String(h.result)) : null,
    })),
    payments: db
      .prepare(
        'SELECT horizon,wallet,amount AS amountMicros,signature,reason FROM rating_payments WHERE id=? ORDER BY horizon,wallet',
      )
      .all(id) as unknown as RatingDetail['payments'],
  } satisfies RatingDetail)
})
