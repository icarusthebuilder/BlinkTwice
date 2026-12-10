import type { Fact, Mode, Pool, Snapshot, Receipt } from './domain'
import { observeForecastInputs } from './forecast-inputs'
import { rules } from './methodology'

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
type Outputs = Pick<Receipt, 'facts' | 'estimates' | 'shadow' | 'grade' | 'gt' | 'reserve'> & {
  forecastTrace: ForecastTrace
}

export function deriveForecast(
  pool: Pick<Pool, 'mint' | 'pool'>,
  evidence: Snapshot[],
  mode: Mode,
): Outputs {
  const observations = observeForecastInputs(pool, evidence, mode)
  const { liquidity, concentration, developer, buys, sells, mint, freeze } = observations
  function factor(
    id: string,
    inputs: Fact[],
    calculate: (...values: number[]) => number | null,
  ): Factor {
    const values = inputs.map((input) => input.value)
    const complete = values.every((value): value is number => value !== null)
    const raw = complete ? calculate(...values) : null
    return {
      id,
      inputs: inputs.map(({ source, field }) => ({ source, field })),
      labels: inputs.map((input) => input.label),
      value: raw === null ? null : Math.max(0, Math.min(1, raw)),
      missing: raw !== null ? null : complete ? 'no_trades' : 'missing_input',
    }
  }
  const factors = [
    factor('liquidity', [liquidity], (usd) => 1 - Math.min(usd / 100000, 1)),
    factor('holder_concentration', [concentration], (pct) => pct / 100),
    factor('developer_holdings', [developer], (pct) => pct / 20),
    factor('sell_fraction', [buys, sells], (b, s) => (b + s > 0 ? s / (b + s) : null)),
    factor('mint_authority', [mint], (flag) => flag),
    factor('freeze_authority', [freeze], (flag) => flag),
  ]
  const known = factors.flatMap((f) => (f.value === null ? [] : [f.value]))
  if (known.length < 2) throw Error('Insufficient observed risk factors')
  const mean = known.reduce((sum, value) => sum + value, 0) / known.length
  const p24 = Math.round((0.08 + mean * 0.84) * 1000) / 1000
  const estimates = { 6: Math.round(p24 * 620) / 1000, 24: p24 }
  const band = rules.gradeBands.findIndex((limit) => p24 < limit)
  const gt = observations.benchmark.value
  return {
    facts: Object.values(observations),
    forecastTrace: { factors, observedCount: known.length, mean },
    estimates,
    grade: rules.grades[band < 0 ? rules.grades.length - 1 : band],
    gt,
    reserve: gt === null ? 0 : rules.reserveMicros,
    shadow: { 6: (estimates[6] + 0.5) / 2, 24: (p24 + 0.5) / 2 },
  }
}

export function defaultSelection(trace: ForecastTrace): string[] {
  const observed = trace.factors.filter((f) => f.value !== null).sort((a, b) => b.value! - a.value!)
  return [observed[0].id, observed.at(-1)!.id]
}

export function citeFactors(
  trace: ForecastTrace,
  selection: string[],
): { explanation: string[]; explanationCitations: ExplanationCitation[] } {
  if (!selection.length || new Set(selection).size !== selection.length)
    throw Error('Invalid explanation selection')
  const factors = selection.map((id) => {
    const factor = trace.factors.find((f) => f.id === id && f.value !== null)
    if (!factor) throw Error('Unobserved explanation factor')
    return factor
  })
  return {
    explanation: factors.flatMap((f) => f.labels),
    explanationCitations: factors.map((f) => ({ factorId: f.id, inputs: f.inputs })),
  }
}
