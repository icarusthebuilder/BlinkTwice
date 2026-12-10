import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync, backup } from 'node:sqlite'
import { Ledger } from '@receipts/engine/ledger'
import { replayForecast } from '@receipts/engine/replay-forecast'
import { replayOutcomes } from '@receipts/engine/replay-outcomes'
import {
  discoveryPaths,
  rankCandidates,
  readDecision,
  scanEligibility,
  type ScanInput,
} from '@receipts/engine/v2/eligibility'
import { reserveTracking, finalizeTracking, replayTracking } from '@receipts/engine/v2/tracking'
import { collectLows, collectReserves } from '@receipts/engine/v2/collector'
import { CoinGecko } from '@receipts/engine/market'
import { TrackingWorker } from '@receipts/engine/v2/tracking-worker'

const start = 1800000000
const mint = '1'.repeat(32),
  pool = '2'.repeat(32)
const input: ScanInput = {
  at: start,
  source: 'fixture',
  pool,
  mint,
  created: start - 3600,
  reserve: 10000,
  volume: 5000,
  infoSource: 'info',
  gtScore: 0,
  infoIssue: null,
  pending: false,
  lastStart: null,
}
const market = {
  async get(path: string) {
    if (path.endsWith('/info')) return { attributes: { gt_score: 0 } }
    if (path !== discoveryPaths[0]) return []
    return [
      {
        attributes: {
          address: pool,
          pool_created_at: new Date((start - 3600) * 1000).toISOString(),
          reserve_in_usd: '10000',
          volume_usd: { h1: '5000' },
        },
        relationships: { base_token: { data: { id: 'solana_' + mint } } },
      },
    ]
  },
}
test('eligibility boundaries, valid zero baseline and deterministic qualifying pool selection', () => {
  for (const overrides of [
    {},
    { gtScore: 100 },
    { created: start - 72 * 3600 },
    { lastStart: start - 86400 },
  ]) {
    assert.equal(rankCandidates([{ ...input, ...overrides }])[0].reason, null)
  }
  for (const overrides of [
    { created: start - 3599 },
    { created: start - 72 * 3600 - 1 },
    { created: null },
    { reserve: 9999 },
    { volume: 4999 },
    { volume: null },
    { gtScore: null },
    { gtScore: 101 },
    { gtScore: -1 },
    { infoIssue: 'not_found' },
    { pending: true },
    { lastStart: start - 86399 },
  ]) {
    assert.ok(rankCandidates([{ ...input, ...overrides }])[0].reason)
  }
  const ranked = rankCandidates([
    { ...input, pool: 'c', reserve: 20000, volume: 0 },
    { ...input, pool: 'b' },
    { ...input, pool: 'a' },
  ])
  assert.deepEqual(
    ranked.map((r) => r.reason),
    ['insufficient_hour_volume', null, 'another_pool_selected'],
  )
  assert.equal(ranked[1].input.pool, 'a')
})

test('independent connections recheck stale decisions and preserve cooldown on restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tracking-'))
  const path = join(dir, 'state.sqlite')
  const first = new Ledger(path),
    second = new Ledger(path)
  try {
    const scan = await scanEligibility(first, market, start)
    assert.equal(readDecision(second.db, scan).decisions[0].input.gtScore, 0)
    reserveTracking(first, 'one', scan, pool, start)
    assert.throws(() => reserveTracking(second, 'two', scan, pool, start), /unavailable/)
    finalizeTracking(first, 'one', start, 2, 10000)
    assert.throws(() => reserveTracking(second, 'two', scan, pool, start + 86399), /unavailable/)
    const fresh = await scanEligibility(second, market, start + 86400)
    reserveTracking(second, 'two', fresh, pool, start + 86400)
    finalizeTracking(second, 'two', start + 86400, 2, 10000)
  } finally {
    first.db.close()
    second.db.close()
  }
  const reopened = new Ledger(path)
  try {
    assert.equal(replayTracking(reopened.db, 'one').pool, pool)
    assert.equal(replayTracking(reopened.db, 'two').mint, mint)
  } finally {
    reopened.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('late and absent pool reads preserve gaps, historical candle lows backfill and conflicts roll back', async () => {
  const ledger = new Ledger(':memory:')
  try {
    const scan = await scanEligibility(ledger, market, start)
    reserveTracking(ledger, 'day', scan, pool, start)
    finalizeTracking(ledger, 'day', start, 2, 10000)
    const missing = new CoinGecko('', async () => new Response(null, { status: 404 }))
    await collectReserves(ledger, 'day', missing, () => start + 1800)
    assert.equal(ledger.db.prepare('SELECT issue FROM pool_observations').get()?.issue, 'not_found')
    let time = start + 21600
    await collectReserves(
      ledger,
      'day',
      {
        async get() {
          time++
          return { attributes: { address: pool, reserve_in_usd: 100 } }
        },
      },
      () => time,
    )
    assert.ok(
      replayTracking(ledger.db, 'day').results[0].missingReserveSlots.includes(start + 21600),
    )
    assert.equal(replayTracking(ledger.db, 'day').results[0].outcome, 'unresolved')
    const candles = (low: number) => ({
      async get() {
        return { attributes: { ohlcv_list: [[start + 21900, 2, 2, low, 2, 1]] } }
      },
    })
    await collectLows(ledger, 'day', candles(0.3), () => start + 86400)
    await collectLows(ledger, 'day', candles(0.3), () => start + 86400)
    await assert.rejects(
      collectLows(ledger, 'day', candles(0.4), () => start + 86400),
      /Conflicting/,
    )
    assert.equal(replayTracking(ledger.db, 'day').results[1].breach?.timestamp, start + 21601)
  } finally {
    ledger.db.close()
  }
})

test('scheduled 24h collection replays both horizons and a restarted worker skips completed slots', async () => {
  const ledger = new Ledger(':memory:')
  let time = start
  let requests = 0
  const provider = {
    async get(path: string) {
      requests++
      if (path.includes('/ohlcv/'))
        return {
          attributes: {
            ohlcv_list: Array.from({ length: 288 }, (_, i) => [
              start + i * 300,
              2,
              2,
              i === 90 ? 0.4 : 2,
              2,
              1,
            ]),
          },
        }
      return { attributes: { address: pool, reserve_in_usd: 10000, base_token_price_usd: 2 } }
    },
  }
  try {
    const scan = await scanEligibility(ledger, market, start)
    reserveTracking(ledger, 'day', scan, pool, start)
    finalizeTracking(ledger, 'day', start, 2, 10000)
    const worker = new TrackingWorker(ledger, provider, () => time)
    for (let slot = 1; slot <= 48; slot++) {
      time = start + 1800 * slot
      await worker.tick()
    }
    assert.deepEqual(
      replayTracking(ledger.db, 'day').results.map((result) => result.outcome),
      ['survived', 'collapse'],
    )
    await new TrackingWorker(ledger, provider, () => time).tick()
    assert.equal(requests, 50)
  } finally {
    ledger.db.close()
  }
})

test('historical ledger migration preserves receipt bodies, IDs, foreign keys and replay', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'historical-'))
  const path = join(dir, 'copy.sqlite')
  const localHistory = process.env.RECEIPTS_TEST_HISTORY
  const source = localHistory
    ? new DatabaseSync(localHistory, { readOnly: true })
    : new DatabaseSync(':memory:')
  try {
    if (!localHistory) {
      const entry = JSON.parse(readFileSync('test/fixtures/v1-receipt.json', 'utf8'))
      source.exec(`CREATE TABLE receipts(id TEXT PRIMARY KEY,mint TEXT UNIQUE,body TEXT NOT NULL,start INTEGER,signature TEXT,reserve INTEGER NOT NULL,closed INTEGER DEFAULT 0);
        CREATE TABLE claims(id TEXT REFERENCES receipts(id),wallet TEXT,at INTEGER,PRIMARY KEY(id,wallet));`)
      source
        .prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?,0)')
        .run(
          entry.id,
          entry.receipt.mint,
          JSON.stringify(entry.receipt),
          entry.start,
          null,
          entry.receipt.reserve,
        )
      source
        .prepare('INSERT INTO claims VALUES(?,?,?)')
        .run(entry.id, 'fixture-wallet', entry.start)
    }
    const before = source.prepare('SELECT * FROM receipts ORDER BY rowid').all()
    assert.ok(before.length)
    await backup(source, path)
    const ledger = new Ledger(path)
    try {
      assert.deepEqual(ledger.db.prepare('SELECT * FROM receipts ORDER BY rowid').all(), before)
      for (const table of ['outcomes', 'claims', 'payments', 'publications']) {
        if (!source.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(table)) continue
        assert.deepEqual(
          ledger.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all(),
          source.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all(),
        )
      }
      assert.deepEqual(ledger.db.prepare('PRAGMA foreign_key_check').all(), [])
      for (const entry of ledger.entries()) {
        replayForecast(entry)
        replayOutcomes(entry)
      }
      const entry = ledger.entries()[0]
      assert.throws(() => ledger.insert(entry.receipt, 10000000), /Mint already rated/)
    } finally {
      ledger.db.close()
    }
  } finally {
    source.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
