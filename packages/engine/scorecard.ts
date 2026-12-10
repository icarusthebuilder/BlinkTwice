import type { Horizon } from './domain'
import { mean, observeHorizon, type ConfirmedEntry } from './evaluation'

import type { HorizonScorecard } from '@receipts/contracts/scorecard'
export type { HorizonScorecard } from '@receipts/contracts/scorecard'

export function scoreHorizon(entries: ConfirmedEntry[], horizon: Horizon): HorizonScorecard {
  const observations = entries.map((entry) => observeHorizon(entry, horizon))
  const scored = observations.filter((row) => row.status === 'scored')
  const matched = scored.filter((row) => row.match !== 'unmatched')
  const wins = matched.filter((row) => row.match === 'win').length
  const losses = matched.filter((row) => row.match === 'loss').length
  const ties = matched.length - wins - losses
  const correctTies = matched.filter((row) => row.match === 'tie' && row.missed === false).length
  const agentCorrect = wins + correctTies
  const benchmarkCorrect = losses + correctTies
  return {
    horizon,
    total: entries.length,
    scored: scored.length,
    unresolved: observations.filter((row) => row.status === 'unresolved').length,
    pending: observations.filter((row) => row.status === 'pending').length,
    meanBrier: mean(scored.map((row) => row.activeBrier!)),
    missingBenchmark: scored.length - matched.length,
    matched: matched.length,
    agentCorrect,
    benchmarkCorrect,
    agentAccuracy: matched.length ? agentCorrect / matched.length : null,
    benchmarkAccuracy: matched.length ? benchmarkCorrect / matched.length : null,
    wins,
    losses,
    ties,
  }
}
