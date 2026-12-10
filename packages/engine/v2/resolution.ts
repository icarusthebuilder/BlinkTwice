import Big from 'big.js'
import type { Horizon } from '../domain'
import { methodology } from './methodology'

export interface PoolWindow {
  commitmentTime: number
  referencePriceUsd: number
  referenceReserveUsd: number
  candleLows: readonly { opening: number; lowUsd: number }[]
  reserveSamples: readonly { dueAt: number; reserveUsd: number | null; observedAt?: number }[]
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

function observe(slots: Map<number, number>, time: number, usd: number): void {
  if (!Number.isFinite(usd) || usd < 0) throw Error('Invalid USD observation')
  if (slots.has(time) && slots.get(time) !== usd) throw Error('Conflicting observations at ' + time)
  slots.set(time, usd)
}

function inspectSlots(
  source: Breach['source'],
  observations: Map<number, number>,
  first: number,
  last: number,
  interval: number,
  referenceUsd: number,
): { breach: Breach | null; missing: number[] } {
  if (!Number.isFinite(referenceUsd) || referenceUsd <= 0) throw Error('Invalid reference USD')
  const threshold = Big(referenceUsd).times(methodology.remainingFraction)
  const missing: number[] = []
  let breach: Breach | null = null
  for (let timestamp = first; timestamp <= last; timestamp += interval) {
    const observedUsd = observations.get(timestamp)
    if (observedUsd === undefined) missing.push(timestamp)
    else if (!breach && threshold.gte(observedUsd))
      breach = { source, timestamp, observedUsd, thresholdUsd: threshold.toString() }
  }
  return { breach, missing }
}

export function resolveWindow(window: PoolWindow, horizon: Horizon): WindowResult {
  const start = window.commitmentTime
  const end = start + horizon * 3600
  if (
    ![6, 24].includes(horizon) ||
    start < 0 ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end)
  )
    throw Error('Invalid forecast window')
  const { candleSeconds, reserveIntervalSeconds } = methodology
  const lows = new Map<number, number>()
  for (const { opening, lowUsd } of window.candleLows) {
    if (opening >= start && opening <= end - candleSeconds && opening % candleSeconds === 0)
      observe(lows, opening, lowUsd)
  }
  const reserves = new Map<number, number>()
  const reserveTimes = new Map<number, number>()
  for (const { dueAt, observedAt = dueAt, reserveUsd } of window.reserveSamples) {
    if (
      dueAt > start &&
      dueAt <= end &&
      (dueAt - start) % reserveIntervalSeconds === 0 &&
      observedAt >= dueAt &&
      observedAt < dueAt + reserveIntervalSeconds &&
      observedAt <= end &&
      reserveUsd !== null
    ) {
      observe(reserves, dueAt, reserveUsd)
      if (reserveTimes.has(dueAt) && reserveTimes.get(dueAt) !== observedAt)
        throw Error('Conflicting reserve timestamps')
      reserveTimes.set(dueAt, observedAt)
    }
  }
  const firstOpening = Math.ceil(start / candleSeconds) * candleSeconds
  const prices = inspectSlots(
    'candleLow',
    lows,
    firstOpening,
    end - candleSeconds,
    candleSeconds,
    window.referencePriceUsd,
  )
  const liquidity = inspectSlots(
    'reserve',
    reserves,
    start + reserveIntervalSeconds,
    end,
    reserveIntervalSeconds,
    window.referenceReserveUsd,
  )
  if (liquidity.breach) liquidity.breach.timestamp = reserveTimes.get(liquidity.breach.timestamp)!
  const breach =
    [prices.breach, liquidity.breach]
      .filter((observation): observation is Breach => observation !== null)
      .sort((a, b) => a.timestamp - b.timestamp)[0] ?? null
  const incomplete = prices.missing.length > 0 || liquidity.missing.length > 0
  return {
    horizon,
    outcome: breach ? 'collapse' : incomplete ? 'unresolved' : 'survived',
    breach,
    missingCandleOpenings: prices.missing,
    missingReserveSlots: liquidity.missing,
  }
}
