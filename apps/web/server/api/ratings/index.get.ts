import type { RatingList } from '@receipts/contracts/rating-api'
import { listRatingSummaries } from '@receipts/engine/v2/rating-summary'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts
  const db = ledger.db
  return json({
    mode,
    items: listRatingSummaries(db),
  } satisfies RatingList)
})
