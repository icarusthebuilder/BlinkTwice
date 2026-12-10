import type { Entry, Horizon, Mode } from './domain'
import {
  evaluationCohort,
  horizons,
  mean,
  observeHorizon,
  type HorizonObservation,
} from './evaluation'

interface ReviewRow extends HorizonObservation {
  receipt: string
  due: number
  horizon: Horizon
  version: string
  methodHash: string
  missing: string[]
}

function summarize(rows: ReviewRow[]) {
  const { version, methodHash, horizon } = rows[0]
  return {
    version,
    methodHash,
    horizon,
    total: rows.length,
    scored: rows.filter((row) => row.status === 'scored').length,
    pending: rows.filter((row) => row.status === 'pending').length,
    unresolved: rows.filter((row) => row.status === 'unresolved').length,
    missed: rows.filter((row) => row.missed).length,
    activeMeanBrier: mean(rows.flatMap((row) => row.activeBrier ?? [])),
    shadowMeanBrier: mean(rows.flatMap((row) => row.shadowBrier ?? [])),
  }
}

import type { DailyReview } from '@receipts/contracts/scorecard'
export type { DailyReview } from '@receipts/contracts/scorecard'

export function review(entries: Entry[], day: string, mode: Mode): DailyReview {
  const end = Date.parse(day + 'T00:00:00Z') / 1000
  const results: ReviewRow[] = []
  for (const entry of evaluationCohort(entries, mode)) {
    for (const horizon of horizons) {
      const due = entry.start + horizon * 3600
      if (due < end - 86400 || due >= end) continue
      results.push({
        receipt: entry.id,
        horizon,
        due,
        version: entry.receipt.rules.version,
        methodHash: entry.receipt.methodHash,
        missing: entry.receipt.facts
          .filter((fact) => fact.value === null)
          .map((fact) => fact.label),
        ...observeHorizon(entry, horizon),
      })
    }
  }
  results.sort(
    (a, b) => a.due - b.due || a.receipt.localeCompare(b.receipt, 'en') || a.horizon - b.horizon,
  )
  const groups = new Map<string, ReviewRow[]>()
  for (const row of results) {
    const key = JSON.stringify([row.version, row.methodHash, row.horizon])
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return {
    formatVersion: 2,
    day,
    mode,
    decision: 'Retain active method; collect forward evidence.',
    missed: results.filter((row) => row.missed).length,
    summaries: Array.from(groups.values(), summarize),
    results,
  }
}
