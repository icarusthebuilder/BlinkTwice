import type {
  Rating,
  RatingReview,
  TrackRecord,
  IssuedReceipt,
  RatingRecord,
  HorizonScore,
  WindowResult,
} from './rating-model'
import type { Horizon, Mode } from './receipts'
export interface RatingSummary {
  token?: { name?: string; symbol?: string; imageUrl?: string }
  id: string
  start: number | null
  signature: string | null
  pool: string
  reasons: Rating['claims']
  mint: string
  grade: string
  p6h: number
  p24h: number
  status: 'pending' | 'rejected' | 'open' | 'settled'
}
export interface RatingHorizon {
  horizon: Horizon
  lockedMicros: number
  settlement: { result: WindowResult; score: HorizonScore; claimantCount: number } | null
}
export interface RatingDetail {
  token?: RatingSummary['token']
  mode: Mode
  id: string
  coverageRule: string
  receipt: IssuedReceipt
  analyst: RatingRecord
  status: RatingSummary['status']
  reason: string | null
  signature: string | null
  start: number | null
  claimDeadline: number | null
  horizons: RatingHorizon[]
  payments: {
    horizon: Horizon
    amountMicros: number
    signature: string | null
    reason: string | null
    wallet: string
  }[]
}
export interface Verification {
  content: boolean
  onchain: boolean | null
  simulated?: boolean
  status: string
  reason?: string
  time?: number | null
}

export interface RatingList {
  mode: Mode
  items: RatingSummary[]
}
export interface SignedClaim {
  wallet: string
  signature: string
}
export interface AcceptedClaim {
  rating: string
  status: 'active'
}
export type TrackRecordResponse = TrackRecord & { mode: Mode }
export interface ReviewIndex {
  mode: Mode
  days: string[]
}
export interface ReviewDetail {
  mode: Mode
  body: RatingReview
  hash: string
  signature: string | null
}
