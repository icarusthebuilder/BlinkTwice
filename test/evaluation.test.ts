import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { api } from './nitro-http'
import { digest, resolve, type Entry, type Horizon, type Mode, type Candle } from '@receipts/engine/domain'
import { Ledger } from '@receipts/engine/ledger'
import { review } from '@receipts/engine/review'
import { publishDailyReviews } from '@receipts/engine/publications'
import { forwardEvaluation } from '@receipts/engine/calibration'

const fixture: Entry = JSON.parse(
  readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
)
const day = '2026-12-04'
const midnight = Date.parse(day + 'T00:00:00Z') / 1000
const start = midnight - 86400

function entry(id: string, gt: number | null = 80, mode: Mode = 'demo'): Entry {
  return {
    ...fixture,
    id,
    start,
    results: [],
    receipt: {
      ...fixture.receipt,
      mint: id,
      mode,
      gt,
      estimates: { 6: 0.75, 24: 0.25 },
      shadow: { 6: 0.625, 24: 0.375 },
      reference: [start - 300, 1],
    },
  }
}

function outcome(e: Entry, horizon: Horizon, value: 'collapse' | 'survived' | 'unresolved') {
  const candles: Candle[] =
    value === 'unresolved'
      ? []
      : Array.from({ length: horizon * 12 }, (_, i) => [
          e.start! + i * 300,
          value === 'collapse' ? 0.2 : 1,
        ])
  return resolve(e.receipt, e.start!, horizon, candles, 'synthetic candles')
}

function insert(ledger: Ledger, e: Entry): string {
  const id = ledger.insert(e.receipt, Number.MAX_SAFE_INTEGER)
  if (e.start !== null) ledger.confirm(id, e.start, e.receipt.mode === 'live' ? 'fixture' : null)
  for (const result of e.results) ledger.save(id, result)
  return id
}

test('scorecard reconciles both matched accuracies and all scored Brier losses', async () => {
  const ledger = new Ledger(':memory:')
  for (const [id, gt, result] of [
    ['win', 80, 'collapse'],
    ['loss', 80, 'survived'],
    ['correct tie', 20, 'collapse'],
    ['wrong tie', 20, 'survived'],
    ['no benchmark', null, 'collapse'],
    ['gaps', 80, 'unresolved'],
  ] as const) {
    const e = entry(id, gt)
    e.results.push(outcome(e, 6, result))
    if (id === 'win') e.results.push(outcome(e, 24, 'survived'))
    insert(ledger, e)
  }
  insert(ledger, entry('pending'))
  insert(ledger, entry('live', 80, 'live'))
  insert(ledger, { ...entry('draft'), start: null })
  const other = entry('other')
  other.receipt.rules = { ...other.receipt.rules, version: 'other' }
  insert(ledger, other)
  const app = api(ledger, 'demo')
  const version = fixture.receipt.rules.version
  const report = await (await app.request('/api/scorecard?version=' + version)).json()
  assert.equal(report.mode, 'demo')
  assert.deepEqual(report.horizons, [
    {
      horizon: 6,
      total: 7,
      scored: 5,
      unresolved: 1,
      pending: 1,
      meanBrier: 0.2625,
      missingBenchmark: 1,
      matched: 4,
      agentCorrect: 2,
      benchmarkCorrect: 2,
      agentAccuracy: 0.5,
      benchmarkAccuracy: 0.5,
      wins: 1,
      losses: 1,
      ties: 2,
    },
    {
      horizon: 24,
      total: 7,
      scored: 1,
      unresolved: 0,
      pending: 6,
      meanBrier: 0.0625,
      missingBenchmark: 0,
      matched: 1,
      agentCorrect: 1,
      benchmarkCorrect: 1,
      agentAccuracy: 1,
      benchmarkAccuracy: 1,
      wins: 0,
      losses: 0,
      ties: 1,
    },
  ])
  const empty = await (await app.request('/api/scorecard?version=missing')).json()
  for (const h of empty.horizons) {
    assert.deepEqual(
      [h.total, h.meanBrier, h.agentAccuracy, h.benchmarkAccuracy],
      [0, null, null, null],
    )
  }
  const calibration = await (await app.request('/api/calibration?version=' + version)).json()
  for (const h of calibration.horizons) assert.equal(h.developmentMints + h.testMints, 7)
  ledger.db.close()
})

test('holdout uses receipt ID to break equal commitment times', () => {
  const a = entry('a')
  const z = entry('z')
  z.results.push(outcome(z, 6, 'collapse'))
  const expected = forwardEvaluation([a, z], 6)
  assert.deepEqual(forwardEvaluation([z, a], 6), expected)
  assert.equal((expected as { scored: number }).scored, 1)
})

test('daily review freezes due horizons with pinned versions at UTC boundaries', () => {
  const a = entry('a')
  a.start = start - 6 * 3600
  a.results.push(outcome(a, 6, 'collapse'), outcome(a, 24, 'unresolved'))
  const b = entry('b')
  b.start = a.start
  b.receipt.rules = { ...b.receipt.rules, version: 'other' }
  b.receipt.methodHash = 'other-hash'
  const excluded = entry('end')
  excluded.start = midnight - 6 * 3600
  const entries = [b, excluded, a, entry('live', 80, 'live'), { ...entry('draft'), start: null }]
  const snapshot = review(entries, day, 'demo')
  assert.equal(snapshot.formatVersion, 2)
  assert.deepEqual(
    snapshot.results.map((r) => [r.receipt, r.horizon, r.status]),
    [
      ['a', 6, 'scored'],
      ['b', 6, 'pending'],
      ['a', 24, 'unresolved'],
      ['b', 24, 'pending'],
    ],
  )
  assert.equal(snapshot.results[0].due, start)
  assert.equal(snapshot.results[0].shadowBrier, 0.140625)
  assert.equal(snapshot.summaries.length, 4)
  assert.equal(snapshot.results[1].methodHash, 'other-hash')
  for (const row of snapshot.results.slice(1))
    assert.deepEqual([row.missed, row.activeBrier, row.shadowBrier], [null, null, null])
  assert.equal(digest(snapshot), digest(review(entries.reverse(), day, 'demo')))
})

test('reopened worker anchors the original pending snapshot even on a later day', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'receipts-review-'))
  const path = join(folder, 'ledger.sqlite')
  let ledger = new Ledger(path)
  try {
    const e = entry('late', 80, 'live')
    const id = insert(ledger, e)
    let attempted = ''
    await assert.rejects(
      publishDailyReviews(ledger, day, async (hash) => {
        attempted = hash
        throw Error('offline')
      }),
      /offline/,
    )
    ledger.db.close()
    ledger = new Ledger(path)
    const synthetic = entry('late')
    ledger.save(id, outcome(synthetic, 6, 'collapse'))
    const hashes: string[] = []
    const commit = async (hash: string) => {
      hashes.push(hash)
      return { signature: 'fixture-' + hash, time: midnight }
    }
    await publishDailyReviews(ledger, '2026-12-05', commit)
    await publishDailyReviews(ledger, '2026-12-05', commit)
    const frozen = ledger.publications().find((p) => p.id === 'review/' + day)!
    assert.equal(digest(frozen.body), attempted)
    assert.equal(frozen.signature, 'fixture-' + attempted)
    assert.equal((frozen.body as ReturnType<typeof review>).results[0].status, 'pending')
    assert.equal(hashes.length, 2)
    assert.equal(hashes[0], attempted)
    const report = await (await api(ledger, 'live').request('/api/scorecard')).json()
    assert.equal(report.horizons[0].scored, 1)
  } finally {
    ledger.db.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
