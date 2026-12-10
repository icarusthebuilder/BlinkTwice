import type { Entry, Horizon, Mode, Resolution } from './domain'

export const horizons = [6, 24] as const
export type ConfirmedEntry = Entry & { start: number }

export function evaluationCohort(entries: Entry[], mode: Mode, version?: string): ConfirmedEntry[] {
  return entries.filter(
    (entry): entry is ConfirmedEntry =>
      entry.start !== null &&
      entry.receipt.mode === mode &&
      (!version || entry.receipt.rules.version === version),
  )
}

export interface HorizonObservation {
  status: 'pending' | 'unresolved' | 'scored'
  outcome: Resolution['outcome'] | null
  match: Resolution['match'] | null
  missed: boolean | null
  activeBrier: number | null
  shadowBrier: number | null
}

export function observeHorizon(entry: Entry, horizon: Horizon): HorizonObservation {
  const { receipt } = entry
  const result = entry.results.find((resolution) => resolution.horizon === horizon)
  const scored = result && result.outcome !== 'unresolved'
  const collapsed = result?.outcome === 'collapse'
  return {
    status: scored ? 'scored' : result ? 'unresolved' : 'pending',
    outcome: result?.outcome ?? null,
    match: result?.match ?? null,
    missed: scored
      ? receipt.estimates[horizon] >= receipt.rules.agentThreshold !== collapsed
      : null,
    activeBrier: result?.brier ?? null,
    shadowBrier: scored ? (receipt.shadow[horizon] - Number(collapsed)) ** 2 : null,
  }
}

export function mean(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}
