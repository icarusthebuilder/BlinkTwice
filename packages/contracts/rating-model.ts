import type { Horizon, Mode } from './receipts'
interface Reference {
  opening: number
  priceUsd: number
  priceSource: string
  priceObservedAt: number
  reserveUsd: number
  reserveSource: string
  reserveObservedAt: number
}

export interface IssuedReceipt {
  version: '2.0'
  rating: string
  scan: string
  mint: string
  pool: string
  preparedAt: number
  reference: Reference
  methodologyHash: string
  claimSeconds: number
  dailyClaimLimit: number
  stakeMicrosPerHorizon: number
}
interface Breach {
  source: 'candleLow' | 'reserve'
  timestamp: number
  observedUsd: number
  thresholdUsd: string
}

export interface WindowResult {
  horizon: Horizon
  outcome: 'collapse' | 'survived' | 'unresolved'
  breach: Breach | null
  missingCandleOpenings: number[]
  missingReserveSlots: number[]
}
type Grade = 'AAA' | 'AA' | 'A' | 'BBB' | 'BB' | 'B' | 'CCC' | 'D'
interface Entitlement {
  status: 'unresolved' | 'agentCredit' | 'unclaimed' | 'allocated'
  poolMicros: number
  perClaimantMicros: number
  dustMicros: number
}

export interface HorizonScore {
  horizon: Horizon
  grade: Grade
  benchmarkProbability: number
  agentBrier: number | null
  benchmarkBrier: number | null
  entitlement: Entitlement
}
interface ReviewRow {
  receipt: string
  methodologyHash: string
  horizon: Horizon
  due: number
  outcome: WindowResult['outcome'] | 'pending'
  agentBrier: number | null
  benchmarkBrier: number | null
}
export interface RatingReview {
  day: string
  mode: Mode
  snapshotAt: number
  results: ReviewRow[]
  summaries: {
    scored: number
    meanAgentBrier: number | null
    meanBenchmarkBrier: number | null
    wins: number
    ties: number
    losses: number
    pending: number
    unresolved: number
    horizon: Horizon
  }[]
}
export interface TrackRecord {
  horizon: Horizon
  counts: { rated: number; pending: number; unresolved: number; scored: number }
  comparison: { wins: number; ties: number; losses: number }
  paidMicros: number
  agent: number | null
  benchmark: number | null
  skill: number | null
  daily: { day: string; n: number; agent: number | null; benchmark: number | null }[]
  calibration: {
    min: number
    max: number
    n: number
    meanProbability: number | null
    observed: number | null
  }[]
  grades: {
    observed: number | null
    grade: 'AAA' | 'AA' | 'A' | 'BBB' | 'BB' | 'B' | 'CCC' | 'D'
    n: number
    collapsed: number
  }[]
  misses: { id: string; agent: number; benchmark: number; excess: number }[]
}
const evidenceTools = [
  'get_token_info',
  'get_top_holders',
  'get_holders_chart',
  'get_top_traders',
  'get_pools',
  'get_pool_ohlcv',
  'get_pool_trades',
] as const
export type EvidenceTool = (typeof evidenceTools)[number]
export interface Measurement {
  field: string
  unit: string
  value: number
}
export interface RatingEvidence {
  id: string
  tool: EvidenceTool | 'eligibility'
  source: string
  at: number
  issue: string | null
  fields: Measurement[]
}
export type FallbackReason =
  'no_api_key' | 'provider_failure' | 'tool_budget' | 'invalid_rating' | 'invalid_tool'
export interface AnalystDecision {
  path: 'claude' | 'codex' | 'fallback'
  model: string | null
  reason: FallbackReason | null
  calls: EvidenceTool[]
  corrections: number
  rating: Rating
  contributions: Contribution[]
}

export interface RatingRecord extends AnalystDecision {
  scan: string
  mint: string
  pool: string
  cutoff: number
  evidence: RatingEvidence[]
  rubricVersion: string
  fallbackVersion: string
}
interface Claim {
  evidenceId: string
  field: string
  unit: string
  value: number
}
export interface Rating {
  p6h: number
  p24h: number
  grade: string
  summary: string
  claims: Claim[]
}
export interface Contribution {
  feature: string
  logOdds: number
  citations: Claim[]
}
