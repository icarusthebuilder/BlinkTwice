import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import test from 'node:test'
import type { RatingDetail, RatingList } from '@receipts/contracts/rating-api'
import { api } from './nitro-http'
import { Ledger } from '@receipts/engine/ledger'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { ScanRun, interruptPreviousRuns } from '@receipts/engine/v2/scan-run'

async function openFeed(url: string, cursor?: number) {
  const controller = new AbortController()
  const response = await fetch(url, {
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    headers: cursor === undefined ? {} : { 'Last-Event-ID': String(cursor) },
  })
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  async function next() {
    for (;;) {
      const boundary = buffer.indexOf('\n\n')
      if (boundary < 0) {
        const chunk = await reader.read()
        assert.equal(chunk.done, false)
        buffer += chunk.value
        continue
      }
      const frame = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      if (frame.startsWith(':')) continue
      const fields = Object.fromEntries(
        frame.split('\n').map((line) => {
          const separator = line.indexOf(': ')
          return [line.slice(0, separator), line.slice(separator + 2)]
        }),
      )
      return { id: Number(fields.id), event: fields.event, payload: JSON.parse(fields.data) }
    }
  }
  return { next, close: () => controller.abort() }
}

test('HTTP feed streams demo transitions, follows live writes and resumes across ledger reopen', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'receipts-feed-'))
  const path = join(directory, 'ledger.sqlite')
  let ledger = new Ledger(path)
  let routes = api(ledger, 'demo')
  const server = createServer((req, res) => routes.listener(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const url = 'http://127.0.0.1:' + address.port + '/api/feed'
  const feeds: Awaited<ReturnType<typeof openFeed>>[] = []
  try {
    await seedRatingDemo(ledger)
    assert.equal((await fetch(url, { headers: { 'Last-Event-ID': '-1' } })).status, 400)
    const stream = await openFeed(url)
    feeds.push(stream)
    const rows = ledger.db.prepare('SELECT id FROM feed_events ORDER BY id').all()
    const list: RatingList = await (await routes.request('/api/ratings')).json()
    const types = new Set<string>()
    for (const row of rows) {
      const { id, event, payload } = await stream.next()
      types.add(event)
      assert.equal(id, row.id)
      assert.equal(payload.mode, 'demo')
      if (event === 'run.finished') {
        const { run } = await (await routes.request('/api/agent/runs/' + payload.id)).json()
        assert.equal(payload.confirmed, run.confirmed)
        assert.equal(payload.status, run.status)
        continue
      }
      const detail: RatingDetail = await (await routes.request('/api/ratings/' + payload.id)).json()
      if (event === 'rating.created') {
        const summary = list.items.find((entry) => entry.id === detail.id)
        assert.ok(summary)
        assert.equal(summary.pool, detail.receipt.pool)
        assert.deepEqual(payload.reasons, summary.reasons)
        assert.ok(summary.reasons.length > 0)
        for (const { evidenceId, ...measurement } of summary.reasons) {
          const source = detail.analyst.evidence.find((entry) => entry.id === evidenceId)
          assert.deepEqual(
            source?.fields.find((field) => field.field === measurement.field),
            measurement,
          )
        }
        assert.equal(payload.status, 'open')
        assert.equal(payload.signature, detail.signature)
        assert.deepEqual(payload.reasons, detail.analyst.rating.claims.slice(0, 3))
      } else if (event === 'rating.resolved') {
        const { settlement } = detail.horizons.find(
          (h: { horizon: number }) => h.horizon === payload.horizon,
        )!
        assert.ok(settlement)
        assert.equal(payload.y, Number(settlement.result.outcome === 'collapse'))
        assert.equal(payload.brierAgent, settlement.score.agentBrier)
        assert.equal(payload.brierBaseline, settlement.score.benchmarkBrier)
      } else {
        const payment = detail.payments.find(
          (p: { horizon: number; wallet: string }) =>
            p.horizon === payload.horizon && p.wallet === payload.wallet,
        )
        assert.ok(payment)
        assert.equal(payload.signature, payment.signature)
        assert.equal(payload.amountMicros, payment.amountMicros)
      }
    }
    assert.equal(types.size, 4)
    const market = { get: async () => null }
    const failed = new ScanRun(ledger.db, market, 1)
    assert.throws(
      () =>
        ledger.atomic(() => {
          failed.finish(2, 'failed')
          throw Error('rollback')
        }),
      /rollback/,
    )
    assert.equal(
      ledger.db.prepare('SELECT status FROM agent_runs WHERE id=?').get(failed.id)?.status,
      'running',
    )
    failed.finish(2, 'failed')
    const last = await stream.next()
    assert.equal(last.id, Number(rows.at(-1)!.id) + 1)
    assert.equal(last.payload.status, 'failed')
    stream.close()
    ledger.db.close()
    ledger = new Ledger(path)
    routes = api(ledger, 'demo')
    for (let i = 0; i < 55; i++) new ScanRun(ledger.db, market, 3)
    interruptPreviousRuns(ledger.db)
    interruptPreviousRuns(ledger.db)
    const resumed = await openFeed(url, last.id)
    feeds.push(resumed)
    for (let i = 1; i <= 55; i++) {
      const next = await resumed.next()
      assert.equal(next.id, last.id + i)
      assert.equal(next.payload.status, 'interrupted')
    }
    const recent = await openFeed(url)
    feeds.push(recent)
    assert.equal((await recent.next()).id, last.id + 6)
  } finally {
    feeds.forEach((feed) => feed.close())
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    ledger.db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
