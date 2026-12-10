import type { ReviewDetail } from '@receipts/contracts/rating-api'
import { z } from 'zod'
import { readRatingReview } from '@receipts/engine/v2/review-publications'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const day = getRouterParam(event, 'day')!
  if (!z.string().date().safeParse(day).success) return json({ error: 'INVALID_DAY' }, 400)
  const review = readRatingReview(ledger, day)
  return review
    ? json({ mode, ...review } satisfies ReviewDetail)
    : json({ error: 'UNKNOWN_REVIEW' }, 404)
})
