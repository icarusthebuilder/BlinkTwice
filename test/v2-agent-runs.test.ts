import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Ledger } from '@receipts/engine/ledger'
import { api } from './nitro-http'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { clockMarket, demoStart } from '@receipts/engine/demo/rating-market'
import { RatingWorker } from '@receipts/engine/v2/lifecycle-worker'
import { discoveryPaths } from '@receipts/engine/v2/eligibility'
import { interruptPreviousRuns, ScanRun } from '@receipts/engine/v2/scan-run'

const clock = () => demoStart
const chains = {
  balance: async () => 0,
  ratingIssuer: { advance: async () => assert.fail('unexpected issuance') },
  pay: async () => assert.fail('unexpected payout'),
}

test('run API traces demo issuance and validates list and detail requests', async () => {
  const ledger = new Ledger(':memory:')
  try {
    await seedRatingDemo(ledger)
    const routes = api(ledger, 'demo')
    const base = '/api/agent/runs'
    const list = await (await routes.request(base + '?limit=1')).json()
    assert.equal(list.mode, 'demo')
    assert.equal(list.items.length, 1)
    const { run } = await (await routes.request(base + '/' + list.items[0].id)).json()
    assert.equal(run.status, 'completed')
    assert.equal(run.confirmed, 1)
    assert.equal(run.rated, 1)
    const [candidate] = run.decisions
    assert.equal(candidate.outcome, 'confirmed')
    assert.equal(candidate.analystMode, 'fallback')
    assert.equal(candidate.fallbackReason, 'no_api_key')
    assert.equal(run.inputTokens, null)
    assert.equal((await routes.request('/api/ratings/' + candidate.receipt)).status, 200)
    assert.equal((await routes.request(base + '?limit=0')).status, 400)
    assert.equal((await routes.request(base + '/999')).status, 404)
  } finally {
    ledger.db.close()
  }
})

test('scan distinguishes filtered, deferred and issuance failures with measured usage and call count', async () => {
  const ledger = new Ledger(':memory:')
  const fixture = clockMarket(clock)
  let calls = 0
  const market = {
    async get(path: string) {
      calls++
      if (path === discoveryPaths[1]) throw Error('private provider details')
      if (path === discoveryPaths[0]) {
        return Array.from({ length: 5 }, (_, i) => ({
          attributes: {
            address: String(i + 2).repeat(32),
            pool_created_at: new Date((demoStart - 3600) * 1000).toISOString(),
            reserve_in_usd: i === 4 ? 1 : 20000 - i,
            volume_usd: { h1: 6000 },
          },
          relationships: { base_token: { data: { id: 'solana_' + String(i + 1).repeat(32) } } },
        }))
      }
      return fixture.get(path)
    },
  }
  try {
    const session = {
      model: 'test',
      next: async () => ({ candidate: null, usage: { input: 2, output: 1 } }),
    }
    await new RatingWorker(ledger, market, chains, clock, session).scan()
    const { run } = await (await api(ledger, 'live').request('/api/agent/runs/1')).json()
    assert.deepEqual(
      [run.status, run.candidates, run.eligible, run.rated, run.confirmed],
      ['partial', 5, 4, 3, 0],
    )
    assert.deepEqual(
      run.decisions.map((row: { outcome: string }) => row.outcome),
      ['failed', 'failed', 'failed', 'deferred', 'filtered'],
    )
    assert.equal(run.decisions[0].reason, 'insufficient_unallocated_reserve')
    assert.equal(run.decisions[3].reason, 'scan_limit')
    assert.equal(run.decisions[4].reason, 'insufficient_reserve')
    assert.deepEqual([run.inputTokens, run.outputTokens], [12, 6])
    assert.equal(run.marketCalls, calls)
    assert.equal(run.feeds[1].issue, 'provider_unavailable')
    assert.ok(!JSON.stringify(run).includes('private provider details'))
  } finally {
    ledger.db.close()
  }
})

test('empty discovery differs from an outage; an interrupted run survives reopening an older ledger', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'agent-runs-'))
  const path = join(folder, 'ledger.sqlite')
  let ledger = new Ledger(path)
  try {
    ledger.db.exec('DROP TABLE agent_attempts; DROP TABLE agent_runs')
    ledger.db.close()
    ledger = new Ledger(path)
    const empty = { get: async () => [] }
    await new RatingWorker(ledger, empty, chains, clock, null).scan()
    await new RatingWorker(
      ledger,
      {
        get: async () => {
          throw Error()
        },
      },
      chains,
      clock,
      null,
    ).scan()
    const pending = new ScanRun(ledger.db, empty, clock())
    await pending.market.get(discoveryPaths[0])
    ledger.db.close()
    ledger = new Ledger(path)
    interruptPreviousRuns(ledger.db)
    const { items } = await (await api(ledger, 'live').request('/api/agent/runs')).json()
    assert.deepEqual(
      items.map((row: { status: string }) => row.status),
      ['interrupted', 'failed', 'completed'],
    )
    assert.equal(items[0].marketCalls, 1)
    assert.equal(items[0].finishedAt, null)
    assert.equal(items[1].error, 'discovery_unavailable')
    assert.equal(items[2].candidates, 0)
    assert.equal(items[2].marketCalls, 3)
  } finally {
    ledger.db.close()
    rmSync(folder, { force: true, recursive: true })
  }
})
