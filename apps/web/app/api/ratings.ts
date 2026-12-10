import { apiUrl, requestJson } from './http'
import type {
  SignedClaim,
  AcceptedClaim,
  RatingDetail,
  RatingList,
  Verification,
} from '@receipts/contracts/rating-api'
export type {
  RatingDetail,
  RatingHorizon,
  RatingSummary,
  Verification,
} from '@receipts/contracts/rating-api'

export const readRatings = (signal?: AbortSignal): Promise<RatingList> =>
  requestJson(apiUrl('ratings'), { signal })
const ratingUrl = (id: string): string => apiUrl('ratings/' + encodeURIComponent(id))
export const readRating = (id: string): Promise<RatingDetail> => requestJson(ratingUrl(id))
export function submitRatingClaim(id: string, claim: SignedClaim): Promise<AcceptedClaim> {
  return requestJson(ratingUrl(id) + '/claims', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claim),
  })
}
export const verifyRating = (id: string): Promise<Verification> =>
  requestJson(ratingUrl(id) + '/verify')
