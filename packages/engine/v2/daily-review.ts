import Big from 'big.js'
import type { DatabaseSync } from 'node:sqlite'
import type { Horizon, Mode } from '../domain'
import type { WindowResult } from './resolution'

interface ReviewRow {
  receipt: string
  methodologyHash: string
  horizon: Horizon
  due: number
  outcome: WindowResult['outcome'] | 'pending'
  agentBrier: number | null
  benchmarkBrier: number | null
}

function summarize(rows: ReviewRow[], horizon: Horizon) {
  const counts = { wins: 0, ties: 0, losses: 0, pending: 0, unresolved: 0 }
  let agent = Big(0)
  let benchmark = Big(0)
  for (const row of rows) {
    if (row.horizon !== horizon) continue
    if (row.outcome === 'pending' || row.outcome === 'unresolved') {
      counts[row.outcome]++
      continue
    }
    if (row.agentBrier === null || row.benchmarkBrier === null)
      throw Error('Missing settled Brier loss')
    agent = agent.plus(row.agentBrier)
    benchmark = benchmark.plus(row.benchmarkBrier)
    if (row.agentBrier > row.benchmarkBrier) counts.losses++
    else if (row.agentBrier < row.benchmarkBrier) counts.wins++
    else counts.ties++
  }
  const scored = counts.wins + counts.losses + counts.ties
  return {
    horizon,
    ...counts,
    scored,
    meanAgentBrier: scored ? agent.div(scored).toNumber() : null,
    meanBenchmarkBrier: scored ? benchmark.div(scored).toNumber() : null,
  }
}

import type { RatingReview } from '@receipts/contracts/rating-model'
export type { RatingReview } from '@receipts/contracts/rating-model'

export function buildRatingReview(
  db: DatabaseSync,
  day: string,
  mode: Mode,
  snapshotAt: number,
): RatingReview {
  const start = Date.parse(day + 'T00:00:00Z') / 1000
  const results = db
    .prepare(
      `
    WITH horizons(hours) AS (VALUES (6), (24))
    SELECT i.id AS receipt, json_extract(i.body, '$.methodologyHash') AS methodologyHash,
      hours AS horizon, i.start + hours * 3600 AS due,
      coalesce(json_extract(h.result, '$.result.outcome'), 'pending') AS outcome,
      json_extract(h.result, '$.score.agentBrier') AS agentBrier,
      json_extract(h.result, '$.score.benchmarkBrier') AS benchmarkBrier
    FROM issued_ratings i CROSS JOIN horizons
    LEFT JOIN rating_horizons h ON h.id = i.id AND h.horizon = hours
    WHERE i.signature IS NOT NULL AND i.start >= ? - hours * 3600 AND i.start < ? - hours * 3600
    ORDER BY due, receipt, horizon
  `,
    )
    .all(start, start + 86400) as unknown as ReviewRow[]
  return {
    day,
    mode,
    snapshotAt,
    results,
    summaries: [summarize(results, 6), summarize(results, 24)],
  }
}
