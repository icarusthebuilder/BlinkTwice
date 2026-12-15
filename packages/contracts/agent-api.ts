import type { Horizon, Mode } from './receipts'
import type { RatingSummary } from './rating-api'

export interface ScanRunSummary {
  id: number
  startedAt: number
  finishedAt: number | null
  status: 'running' | 'completed' | 'partial' | 'failed' | 'interrupted'
  scan: string | null
  error: string | null
  marketCalls: number
  inputTokens: number | null
  outputTokens: number | null
  candidates: number | null
  eligible: number | null
  rated: number
  confirmed: number
}

export interface ScanDecision {
  mint: string
  pool: string
  source: string
  outcome:
    | 'filtered'
    | 'deferred'
    | 'not_attempted'
    | 'attempting'
    | 'pending'
    | 'rejected'
    | 'confirmed'
    | 'failed'
  reason: string | null
  rating?: string | null
  receipt?: string | null
  analystMode?: 'fallback' | 'claude' | 'codex' | null
  fallbackReason?: string | null
}
export interface ScanRunDetail extends ScanRunSummary {
  feeds: { source: string; issue: string | null }[]
  decisions: ScanDecision[]
}
export interface RunList {
  mode: Mode
  items: ScanRunSummary[]
}
export interface RunDetail {
  mode: Mode
  run: ScanRunDetail
}

export interface FeedPayloads {
  'rating.created': RatingSummary
  'rating.resolved': {
    id: string
    horizon: Horizon
    y: 0 | 1
    brierAgent: number
    brierBaseline: number
  }
  'payout.sent': {
    id: string
    horizon: Horizon
    wallet: string
    amountMicros: number
    signature: string
  }
  'run.finished': {
    id: number
    status: Exclude<ScanRunSummary['status'], 'running'>
    confirmed: number
  }
}
export type FeedData<Event extends keyof FeedPayloads> = FeedPayloads[Event] & { mode: Mode }
