import type { Candle, Horizon, Receipt, Resolution } from './domain'
import { digest } from './receipt-values'
import { candlePath } from './candle-path'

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

export class CandleConflict extends Error {
  constructor(readonly opening: number) {
    super('Conflicting closes at UTC opening second ' + opening)
  }
}

function windowCloses(
  candles: Candle[],
  start: number,
  end: number,
  step: number,
): Map<number, number> {
  const closes = new Map<number, number>()
  for (const [time, price] of candles) {
    if (time < start || time + step > end || time % step !== 0) continue
    if (!Number.isFinite(price) || price < 0) throw Error('Invalid close')
    if (closes.has(time) && closes.get(time) !== price) throw new CandleConflict(time)
    closes.set(time, price)
  }
  return closes
}

function inspectCoverage(
  closes: Map<number, number>,
  first: number,
  end: number,
  step: number,
  threshold: number,
) {
  const missingRanges: OpeningPair[] = []
  let witnessed: OpeningPair | null = null
  let concealed: OpeningPair | null = null
  let priorLow = false
  let priorPossible = false
  let expectedCandles = 0
  for (let time = first; time + step <= end; time += step) {
    expectedCandles++
    const close = closes.get(time)
    const low = close !== undefined && close <= threshold
    const possible = low || close === undefined
    if (close === undefined) {
      const range = missingRanges.at(-1)
      if (range && range[1] === time - step) range[1] = time
      else missingRanges.push([time, time])
    }
    if (priorLow && low) witnessed ??= [time - step, time]
    if (priorPossible && possible) concealed ??= [time - step, time]
    priorLow = low
    priorPossible = possible
  }
  const outcome: Resolution['outcome'] = witnessed
    ? 'collapse'
    : concealed
      ? 'unresolved'
      : 'survived'
  return { outcome, decisivePair: witnessed ?? concealed, missingRanges, expectedCandles }
}

export function resolve(
  receipt: Receipt,
  start: number,
  horizon: Horizon,
  candles: Candle[],
  source: string,
): Resolution {
  if (
    (horizon !== 6 && horizon !== 24) ||
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isSafeInteger(start + horizon * 3600)
  )
    throw Error('Invalid resolution window')
  const end = start + horizon * 3600
  if (receipt.mode === 'live' && source !== candlePath(receipt.pool, end))
    throw Error('Resolution source does not match the committed pool and cutoff')
  const step = receipt.rules.candleSeconds
  const threshold = receipt.reference[1] * receipt.rules.remainingFraction
  const closes = windowCloses(candles, start, end, step)
  const ordered = [...closes].sort(([a], [b]) => a - b)
  const { outcome, ...coverage } = inspectCoverage(
    closes,
    Math.ceil(start / step) * step,
    end,
    step,
    threshold,
  )
  const probability = receipt.estimates[horizon]
  const agentCall = probability >= receipt.rules.agentThreshold ? 'collapse' : 'survived'
  const benchmarkCall =
    receipt.gt === null ? null : receipt.gt < receipt.rules.gtThreshold ? 'collapse' : 'survived'
  const match =
    outcome === 'unresolved' || benchmarkCall === null
      ? 'unmatched'
      : agentCall === benchmarkCall
        ? 'tie'
        : agentCall === outcome
          ? 'win'
          : 'loss'
  return {
    horizon,
    source,
    candles: ordered,
    outcome,
    match,
    brier: outcome === 'unresolved' ? null : (probability - Number(outcome === 'collapse')) ** 2,
    resolutionTrace: {
      version: 1,
      start,
      end,
      ...coverage,
      observedCandles: closes.size,
      candleHash: digest(ordered),
      referencePrice: receipt.reference[1],
      collapseThreshold: threshold,
      probability,
      gtScore: receipt.gt,
      agentCall,
      benchmarkCall,
    },
  }
}
