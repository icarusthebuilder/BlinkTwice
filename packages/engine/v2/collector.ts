import { candlePath } from '../candle-path'
import type { Ledger } from '../ledger'
import { describeIssue, now, type CoinGecko } from '../market'
import { candleFields } from '../market-contracts'
import { fieldAt, numberOf } from '../receipt-values'
import { methodology } from './methodology'
import { saveObservation, trackingWindow, type Observation } from './tracking'

type Provider = Pick<CoinGecko, 'get'>

function usd(value: unknown): number | null {
  const amount = numberOf(value)
  return amount !== null && amount >= 0 ? amount : null
}

export async function collectReserves(
  ledger: Ledger,
  id: string,
  market: Provider,
  clock = now,
): Promise<void> {
  const { start, pool } = trackingWindow(ledger.db, id)
  const source = '/onchain/networks/solana/pools/' + pool
  const interval = methodology.reserveIntervalSeconds
  const existing = new Set(
    ledger.db
      .prepare("SELECT slot FROM pool_observations WHERE id=? AND kind='reserve'")
      .all(id)
      .map((row) => Number(row.slot)),
  )
  for (let slot = start + interval; slot <= start + 86400 && slot <= clock(); slot += interval) {
    if (existing.has(slot)) continue
    const began = clock()
    const sample: Observation = {
      kind: 'reserve',
      slot,
      source,
      observedAt: began,
      value: null,
      price: null,
      issue: 'missed_slot',
    }
    if (began === slot) {
      try {
        const response = await market.get(source)
        sample.observedAt = clock()
        if (fieldAt(response, 'attributes.address') !== pool) sample.issue = 'pool_mismatch'
        else if (
          sample.observedAt < slot ||
          sample.observedAt >= slot + interval ||
          sample.observedAt > start + 86400
        )
          sample.issue = 'late_response'
        else {
          sample.value = usd(fieldAt(response, 'attributes.reserve_in_usd'))
          sample.price = usd(fieldAt(response, 'attributes.base_token_price_usd'))
          sample.issue = sample.value === null ? 'missing_reserve' : null
        }
      } catch (error) {
        sample.observedAt = clock()
        sample.issue = describeIssue(error)
      }
    }
    saveObservation(ledger.db, id, sample)
  }
}

export async function collectLows(
  ledger: Ledger,
  id: string,
  market: Provider,
  clock = now,
  through = Infinity,
): Promise<void> {
  const { start, pool } = trackingWindow(ledger.db, id)
  const end = Math.min(clock(), start + 86400, through)
  if (end < start + methodology.candleSeconds) return
  const source = candlePath(pool, end)
  const response = await market.get(source)
  const rows = candleFields.parse(fieldAt(response, 'attributes')).ohlcv_list
  const observedAt = clock()
  ledger.atomic(() => {
    for (const [slot, , , low] of rows) {
      if (slot < start || slot + 300 > end || slot % 300 !== 0) continue
      if (low < 0 || !Number.isFinite(low)) throw Error('Invalid candle low')
      saveObservation(ledger.db, id, {
        kind: 'low',
        slot,
        source,
        observedAt,
        value: low,
        price: null,
        issue: null,
      })
    }
  })
}
