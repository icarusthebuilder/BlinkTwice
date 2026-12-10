import type { ReviewDetail, ReviewIndex } from '@receipts/contracts/rating-api'
import { apiUrl, requestJson } from './http'

export const readReviewDays = (): Promise<ReviewIndex> => requestJson(apiUrl('ratings/reviews'))
export const readReview = (day: string): Promise<ReviewDetail> =>
  requestJson(apiUrl('ratings/reviews/' + encodeURIComponent(day)))
