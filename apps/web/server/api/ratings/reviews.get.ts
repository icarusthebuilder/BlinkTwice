import type { ReviewIndex } from '@receipts/contracts/rating-api'
import { ratingReviewDays } from '@receipts/engine/v2/review-publications'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts
  return json({ mode, days: ratingReviewDays(ledger) } satisfies ReviewIndex)
})
