import Big from 'big.js'
import type { Horizon } from '../domain'
import { methodology } from './methodology'
import type { WindowResult } from './resolution'

export interface ForecastInputs {
  probabilities: Readonly<Record<Horizon, number>>
  gtScore: number
}

type Grade = (typeof methodology.grades)[number]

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

function probability(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw Error('Invalid forecast probability')
  return value
}

export function gradeForecast(probability24h: number): Grade {
  const p = probability(probability24h)
  const band = methodology.gradeUpperBounds.findIndex((upper) => p < upper)
  return methodology.grades[band < 0 ? methodology.grades.length - 1 : band]
}

function benchmark(gtScore: number): Big {
  if (!Number.isFinite(gtScore) || gtScore < 0 || gtScore > 100) throw Error('Invalid GT Score')
  const p = Big(1).minus(Big(gtScore).times('0.01'))
  if (p.lt(methodology.benchmarkMin)) return Big(methodology.benchmarkMin)
  if (p.gt(methodology.benchmarkMax)) return Big(methodology.benchmarkMax)
  return p
}

function allocate(excessLoss: Big | null, claimants: number): Entitlement {
  const zero = { poolMicros: 0, perClaimantMicros: 0, dustMicros: 0 }
  if (excessLoss === null) return { status: 'unresolved', ...zero }
  if (excessLoss.lte(0)) return { status: 'agentCredit', ...zero }
  const poolMicros = excessLoss
    .times(methodology.stakeMicrosPerHorizon)
    .round(0, Big.roundDown)
    .toNumber()
  if (!claimants) return { status: 'unclaimed', ...zero, poolMicros }
  const perClaimantMicros = Math.floor(poolMicros / claimants)
  return { status: 'allocated', poolMicros, perClaimantMicros, dustMicros: poolMicros % claimants }
}

export function scoreHorizon(
  forecast: ForecastInputs,
  result: Pick<WindowResult, 'horizon' | 'outcome'>,
  claimants: number,
): HorizonScore {
  if (!Number.isSafeInteger(claimants) || claimants < 0) throw Error('Invalid claimant count')
  probability(forecast.probabilities[6])
  const grade = gradeForecast(forecast.probabilities[24])
  const baseline = benchmark(forecast.gtScore)
  const summary = { horizon: result.horizon, grade, benchmarkProbability: baseline.toNumber() }
  if (result.outcome === 'unresolved')
    return {
      ...summary,
      agentBrier: null,
      benchmarkBrier: null,
      entitlement: allocate(null, claimants),
    }
  const observed = Number(result.outcome === 'collapse')
  const agentBrier = Big(forecast.probabilities[result.horizon]).minus(observed).pow(2)
  const benchmarkBrier = baseline.minus(observed).pow(2)
  return {
    ...summary,
    agentBrier: agentBrier.toNumber(),
    benchmarkBrier: benchmarkBrier.toNumber(),
    entitlement: allocate(agentBrier.minus(benchmarkBrier), claimants),
  }
}
