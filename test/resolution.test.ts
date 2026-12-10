import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  readdirSync,
  unlinkSync,
  rmdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { api } from './nitro-http'
import { candlePath } from '@receipts/engine/candle-path'
import type { Candle, Entry } from '@receipts/engine/domain'
import { resolve } from '@receipts/engine/resolution'
import { replayOutcomes } from '@receipts/engine/replay-outcomes'
import { Ledger } from '@receipts/engine/ledger'
import { Worker } from '@receipts/engine/worker'

const archived: Entry = JSON.parse(
  readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
)
const receipt = {
  ...archived.receipt,
  mode: 'live' as const,
  gt: 50,
  estimates: { 6: 0.5, 24: 0.5 },
}
const start = receipt.reference[0] + 310
const first = receipt.reference[0] + 600
const source = candlePath(receipt.pool, start + 6 * 3600)
const candles: Candle[] = Array.from({ length: 71 }, (_, i) => [first + 300 * i, 1])
const check = (observed: Candle[]) => resolve(receipt, start, 6, observed, source)

test('resolution clips partial candles, accepts duplicate observations and records exact threshold calls', () => {
  const low: Candle[] = [[first, 0.3], [first + 300, 0.3], ...candles.slice(2)]
  const result = check(low)
  assert.deepEqual(
    check([...low, low[1], [first - 300, 0], [first + 71 * 300, 0]].reverse() as Candle[]),
    result,
  )
  assert.deepEqual(result.resolutionTrace?.decisivePair, [first, first + 300])
  assert.equal(result.resolutionTrace?.expectedCandles, 71)
  assert.equal(result.resolutionTrace?.observedCandles, 71)
  assert.equal(result.resolutionTrace?.agentCall, 'collapse')
  assert.equal(result.resolutionTrace?.benchmarkCall, 'survived')
  assert.equal(result.match, 'win')
  assert.equal(result.brier, 0.25)
  assert.throws(() => check([...low, candles[0]]), /Conflicting closes/)
  assert.equal(resolve({ ...receipt, gt: 0 }, start, 6, low, source).match, 'tie')
  const missingGt = resolve({ ...receipt, gt: null }, start, 6, low, source)
  assert.equal(missingGt.match, 'unmatched')
  assert.equal(missingGt.brier, 0.25)
})

test('gaps distinguish isolated missing observations, concealed pairs and witnessed collapse', () => {
  assert.equal(check(candles.slice(1)).outcome, 'survived')
  const lowNeighbor = check([[first + 300, 0], ...candles.slice(2)])
  assert.equal(lowNeighbor.outcome, 'unresolved')
  assert.equal(lowNeighbor.match, 'unmatched')
  assert.equal(lowNeighbor.brier, null)
  assert.deepEqual(lowNeighbor.resolutionTrace?.decisivePair, [first, first + 300])
  const gap = check(candles.slice(2))
  assert.deepEqual(gap.resolutionTrace?.missingRanges, [[first, first + 300]])
  const witnessed = check([[first + 600, 0], [first + 900, 0], ...candles.slice(4)])
  assert.equal(witnessed.outcome, 'collapse')
  assert.deepEqual(witnessed.resolutionTrace?.decisivePair, [first + 600, first + 900])
})

test('replay rejects inconsistent scores, candle values, trace and source', () => {
  const result = check(candles)
  const entry = { ...archived, receipt, start, results: [result] }
  for (const change of [
    { brier: 0 },
    { candles: [[first, 2] as Candle, ...candles.slice(1)] },
    { resolutionTrace: { ...result.resolutionTrace!, observedCandles: 0 } },
    { source: candlePath('different', start + 21600) },
    { source: candlePath(receipt.pool, start + 21601) },
  ])
    assert.throws(() => replayOutcomes({ ...entry, results: [{ ...result, ...change }] }))
  const { resolutionTrace, ...legacy } = result
  assert.match(replayOutcomes({ ...entry, results: [legacy] })[0], /legacy fields only/)
})

test('worker retries conflicting and unavailable observations across restart, exports both horizons for offline CLI', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'outcome-restart-'))
  const path = join(dir, 'ledger.sqlite')
  let ledger = new Ledger(path)
  let attempt = 0
  const requests: number[] = []
  const pinned = { ...archived.receipt, mode: 'live' as const }
  const id = ledger.insert(pinned, pinned.reserve)
  ledger.confirm(id, start, 'fixture')
  const worker = () =>
    new Worker(
      ledger,
      {
        discover: async () => [],
        evidence: async () => [],
        candles: async (pool, end) => {
          requests.push(end)
          const observed = [...candles]
          if (end === start + 86400 && ++attempt === 1) observed.push([first, 0])
          if (end === start + 86400 && attempt === 2) throw Error('offline')
          return { source: candlePath(pool, end), candles: observed }
        },
      },
      {
        issuer: { advance: async () => {} },
        balance: async () => 0,
        commit: async () => {
          throw Error('unexpected commit')
        },
        pay: async () => {
          throw Error('unexpected payout')
        },
      },
    )
  try {
    await worker().advance(ledger.entry(id)!)
    const saved = ledger.entry(id)!.results
    assert.equal(saved.length, 1)
    assert.match(ledger.skippedMints()[0].reason, /24h.*Conflicting closes/)
    ledger.db.close()
    ledger = new Ledger(path)
    await worker().advance(ledger.entry(id)!)
    assert.deepEqual(ledger.entry(id)!.results, saved)
    assert.match(ledger.skippedMints()[0].reason, /24h.*unavailable/)
    await worker().advance(ledger.entry(id)!)
    await worker().advance(ledger.entry(id)!)
    assert.deepEqual(requests, [start + 21600, start + 86400, start + 86400, start + 86400])
    const response = await api(ledger, 'live').request('/api/receipts/' + id)
    assert.equal(response.status, 200)
    const exported: Entry = await response.json()
    assert.deepEqual(exported.results[0], saved[0])
    assert.equal(exported.results[1].resolutionTrace?.expectedCandles, 287)
    const file = join(dir, 'receipt.json')
    writeFileSync(file, JSON.stringify(exported))
    const output = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'apps/agent/verify.ts', file, '--outcomes-only'],
      { encoding: 'utf8' },
    )
    assert.match(output, /6h survived/)
    assert.match(output, /24h unresolved/)
  } finally {
    ledger.db.close()
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name))
    rmdirSync(dir)
  }
})
