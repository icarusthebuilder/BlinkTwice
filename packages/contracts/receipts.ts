export type Mode = 'demo' | 'live'
export type Horizon = 6 | 24
export type Candle = [number, number] // UTC opening second and USD close
export interface Snapshot {
  path: string
  at: number
  fields: Record<string, unknown>
  available: boolean
  issue?:
    'access_denied' | 'rate_limited' | 'not_found' | 'malformed_response' | 'provider_unavailable'
}
export interface Pool {
  mint: string
  pool: string
  name: string
  sources: string[]
  liquidity: number
}
export interface Fact {
  label: string
  value: number | null
  unit: string
  source: string
  field: string
}
export interface Receipt extends Pool {
  mode: Mode
  issued: number
  reference: Candle
  facts: Fact[]
  evidence: Snapshot[]
  evidenceHash: string
  methodHash: string
  rules: ReceiptRules
  forecastTrace?: ForecastTrace
  explanationCitations?: ExplanationCitation[]
  reserve: number
  estimates: Record<Horizon, number>
  grade: string
  gt: number | null
  explanation: string[]
  shadow: Record<Horizon, number>
}
export interface Resolution {
  resolutionTrace?: ResolutionTrace
  horizon: Horizon
  outcome: 'collapse' | 'survived' | 'unresolved'
  match: 'win' | 'loss' | 'tie' | 'unmatched'
  brier: number | null
  candles: Candle[]
  source: string
}
export interface Entry {
  id: string
  receipt: Receipt
  start: number | null
  signature: string | null
  results: Resolution[]
  claims: number
  payments: { signature: string; amount: number }[]
}
type SourceField = Pick<Fact, 'source' | 'field'>
interface Factor {
  id: string
  value: number | null
  missing: 'missing_input' | 'no_trades' | null
  inputs: SourceField[]
  labels: string[]
}
export interface ForecastTrace {
  factors: Factor[]
  observedCount: number
  mean: number
}
export interface ExplanationCitation {
  factorId: string
  inputs: SourceField[]
}
type OpeningPair = [number, number]
type Call = 'collapse' | 'survived'

export interface ResolutionTrace {
  version: 1
  start: number
  end: number
  expectedCandles: number
  observedCandles: number
  candleHash: string
  missingRanges: OpeningPair[]
  decisivePair: OpeningPair | null
  referencePrice: number
  collapseThreshold: number
  probability: number
  gtScore: number | null
  agentCall: Call
  benchmarkCall: Call | null
}
interface ReceiptRules {
  version: string
  candleSeconds: number
  consecutiveCloses: number
  remainingFraction: number
  gtThreshold: number
  agentThreshold: number
  claimSeconds: number
  payoutHorizon: number
  reserveMicros: number
  settlementAsset: string
  event: string
  coverage: string
  reference: string
  payout: string
  gradeBands: number[]
  grades: string[]
  forecast: string
  factors: string[]
  shadowVersion: string
  shadowFormula: string
  remainder: string
}
