import type { Horizon, Mode, Resolution } from './receipts'
export interface HorizonScorecard {
  horizon: Horizon
  total: number
  scored: number
  unresolved: number
  pending: number
  meanBrier: number | null
  missingBenchmark: number
  matched: number
  agentCorrect: number
  benchmarkCorrect: number
  agentAccuracy: number | null
  benchmarkAccuracy: number | null
  wins: number
  losses: number
  ties: number
}
type SettlementStatus =
  'awaiting_outcomes' | 'pending' | 'reconciliation' | 'paid' | 'no_payout' | 'ineligible'

export interface SettlementSummary {
  status: SettlementStatus
  simulated: boolean
  claimantCount: number
  confirmedPaymentCount: number
  shareMicroUsdc: number | null
  reason: string | null
}
export interface HorizonObservation {
  status: 'pending' | 'unresolved' | 'scored'
  outcome: Resolution['outcome'] | null
  match: Resolution['match'] | null
  missed: boolean | null
  activeBrier: number | null
  shadowBrier: number | null
}
interface ReviewRow extends HorizonObservation {
  receipt: string
  due: number
  horizon: Horizon
  version: string
  methodHash: string
  missing: string[]
}
export interface DailyReview {
  formatVersion: 2
  day: string
  mode: Mode
  decision: string
  missed: number
  summaries: {
    version: string
    methodHash: string
    horizon: Horizon
    total: number
    scored: number
    pending: number
    unresolved: number
    missed: number
    activeMeanBrier: number | null
    shadowMeanBrier: number | null
  }[]
  results: ReviewRow[]
}
