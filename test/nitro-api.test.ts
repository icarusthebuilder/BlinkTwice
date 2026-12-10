import assert from 'node:assert/strict'
import { once } from 'node:events'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createServer } from 'node:http'
import test from 'node:test'
import { testListener } from './nitro-http'
import bs58 from 'bs58'
import { claimBytes } from '@receipts/contracts/claim-message'
import { seedDemo } from '@receipts/engine/demo'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { Ledger } from '@receipts/engine/ledger'
import type { ApiRuntime } from '../apps/web/server/runtime'

test('Nitro route contracts serve receipts, claims and feed', async (t) => {
  const ledger = new Ledger(':memory:')
  t.after(() => ledger.db.close())
  await seedDemo(ledger)
  const verifier = await seedRatingDemo(ledger)
  const runtime: ApiRuntime = {
    mode: 'demo',
    ledger,
    verifier,
    publisher: null,
    clock: () => 0,
  }
  const server = createServer(testListener(runtime)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  async function check(path: string, status: number, init?: RequestInit, expected?: unknown) {
    const response = await fetch(origin + '/api/' + path, init)
    assert.equal(response.status, status, path)
    const body = await response.json()
    if (expected !== undefined) assert.deepEqual(body, expected, path)
    else assert.ok(body && typeof body === 'object', path)
  }
  const receipt = ledger.entries()[0].id
  const rating = ledger.db
    .prepare('SELECT id,start FROM issued_ratings WHERE start IS NOT NULL LIMIT 1')
    .get()!
  const id = String(rating.id)
  for (const path of [
    'ratings',
    'ledger',
    'scorecard',
    'calibration',
    'ratings/reviews',
    'agent/runs',
    'agent/runs/1',
    'ratings/track-record?horizon=6h',
    'receipts/' + receipt,
    'receipts/' + receipt + '/verify',
    'ratings/' + id,
    'ratings/' + id + '/verify',
  ])
    await check(path, 200)
  await check('mode', 200, undefined, { mode: 'demo' })
  await check('market/pools', 503, undefined, { error: 'CoinGecko API key is not configured.' })
  await check('ratings/reviews/bad', 400, undefined, { error: 'INVALID_DAY' })
  await check('agent/runs?limit=0', 400, undefined, { error: 'INVALID_LIMIT' })
  await check('ratings/track-record?horizon=no', 400, undefined, { error: 'INVALID_HORIZON' })
  await check('ratings/unknown', 404, undefined, { error: 'UNKNOWN_RATING' })
  await check('ratings/' + id + '/claims', 409, { method: 'POST' }, { error: 'LIVE_REQUIRED' })
  await check('feed', 400, { headers: { 'Last-Event-ID': '-1' } }, { error: 'INVALID_FEED_CURSOR' })
  await check(
    'ratings/' + id + '/claims',
    503,
    { method: 'POST', body: 'x'.repeat(8193) },
    { error: 'Request could not be completed' },
  )
  const controller = new AbortController()
  const feed = await fetch(origin + '/api/feed', {
    headers: { 'Last-Event-ID': '1' },
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(22000)]),
  })
  const reader = feed.body!.pipeThrough(new TextDecoderStream()).getReader()
  let frames = ''
  try {
    while (!frames.includes(': heartbeat')) frames += (await reader.read()).value
    assert.match(frames, /^: connected\n\nid: 2\nevent: /)
    const ids = Array.from(frames.matchAll(/^id: (\d+)/gm), (m) => Number(m[1]))
    assert.deepEqual(
      ids,
      ledger.db
        .prepare('SELECT id FROM feed_events WHERE id>1 ORDER BY id')
        .all()
        .map((row) => Number(row.id)),
    )
  } finally {
    controller.abort()
  }
  runtime.mode = 'live'
  runtime.clock = () => Number(rating.start)
  ledger.db.prepare("UPDATE issued_ratings SET status='open' WHERE id=?").run(id)
  const keys = generateKeyPairSync('ed25519')
  const wallet = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  const signature = bs58.encode(sign(null, claimBytes(id, wallet), keys.privateKey))
  const path = 'ratings/' + id + '/claims'
  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet, signature }),
  }
  await check(path, 400, { ...init, body: '{}' }, { error: 'BAD_SIGNATURE' })
  await check(path, 201, init, { rating: id, status: 'active' })
  await check(path, 409, init, { error: 'ALREADY_CLAIMED' })
})
