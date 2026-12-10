import assert from 'node:assert/strict'
import test from 'node:test'
import { auditRating, latestCommitted } from '@receipts/engine/v2/rating-audit'
import { api } from './nitro-http'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { Ledger } from '@receipts/engine/ledger'
import type { RatingDetail, Verification } from '@receipts/contracts/rating-api'

const base = 'http://localhost'

test('automatic selection uses finalized start then ascending ID, regardless of listing order', () => {
  const committed = (id: string, start: number) => ({ id, start, signature: 'signature' })
  assert.equal(
    latestCommitted([
      { id: 'draft', start: null, signature: null },
      committed('winner', 5),
      committed('b', 10),
      committed('a', 10),
      { id: 'unsigned', start: 20, signature: null },
    ]),
    'a',
  )
})

test('empty listing has an explicit result', async () => {
  const report = await auditRating(base, undefined, async () =>
    Response.json({ mode: 'live', items: [] }),
  )
  assert.equal(report.verdict, 'no_committed_rating')
})

test('audits the v2 endpoints and separates a simulated commitment from recorded outcomes', async () => {
  const ledger = new Ledger(':memory:')
  try {
    const routes = api(ledger, 'demo', { verifier: await seedRatingDemo(ledger) })
    const get: typeof fetch = (url) => routes.request(new URL(String(url)).pathname)
    const latest = await auditRating(base, undefined, get)
    assert.equal(latest.verdict, 'simulated')
    assert.equal(latest.verification?.onchain, null)
    assert.equal(latest.rating?.horizons[0].status, 'unresolved')
    assert.ok(latest.rating?.forecast.citations.every((c) => c.source && c.observedAt))

    const settled = ledger.db.prepare("SELECT id FROM issued_ratings WHERE status='settled'").get()
    const id = String(settled?.id)
    const detail: RatingDetail = await (await get(base + '/api/ratings/' + id)).json()
    const six = detail.horizons[0].settlement
    assert.ok(six)
    six.score.agentBrier = 0
    detail.horizons[1].settlement = null
    detail.mode = 'live'
    const due = (detail.start! + 24 * 3600) * 1000
    async function pinned(proof: Verification, time = due) {
      const getPinned: typeof fetch = async (url) => {
        const path = new URL(String(url)).pathname
        if (path === '/api/ratings/' + id + '/verify') return Response.json(proof)
        if (path === '/api/mode') return Response.json({ mode: 'live' })
        assert.equal(path, '/api/ratings/' + id)
        assert.ok(proof.content)
        return Response.json(detail)
      }
      return auditRating(base, id, getPinned, () => time)
    }
    const verified = { status: 'verified', content: true, onchain: true }
    const before = await pinned(verified, due - 1)
    assert.equal(before.verdict, 'verified')
    assert.equal(before.id, id)
    assert.equal(before.rating?.horizons[0].settlement?.score.agentBrier, 0)
    assert.equal(before.rating?.horizons[1].status, 'open')
    const after = await pinned({ status: 'unavailable', content: true, onchain: null })
    assert.equal(after.verdict, 'inconclusive')
    assert.equal(after.rating?.horizons[1].status, 'awaiting_settlement')
    assert.equal(after.rating?.horizons[1].dueAt, new Date(due).toISOString())
    assert.equal(
      (await pinned({ status: 'mismatch', content: true, onchain: false })).verdict,
      'failed',
    )
    assert.equal(
      (await pinned({ status: 'content_mismatch', content: false, onchain: null })).verdict,
      'failed',
    )
  } finally {
    ledger.db.close()
  }
})
