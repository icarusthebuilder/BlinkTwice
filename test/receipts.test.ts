import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import bs58 from 'bs58'
import { digest, makeReceipt, resolve } from '@receipts/engine/domain'
import type { Candle, Snapshot } from '@receipts/engine/domain'
import { claimMessage, validClaim } from '@receipts/engine/claims'
import { api } from './nitro-http'
import { Ledger } from '@receipts/engine/ledger'
import { seedDemo } from '@receipts/engine/demo'
import { settle, settlementSummary } from '@receipts/engine/settlement'

const at = 1800000000
const evidence: Snapshot[] = [
  {
    path: '/fixture/pools/pool',
    at,
    available: true,
    fields: { reserve_in_usd: 150000, transactions: { h1: { buys: 20, sells: 2 } } },
  },
  {
    path: '/fixture/tokens/mint/info',
    at,
    available: true,
    fields: { gt_score: 15, mint_authority: 'no', freeze_authority: 'no' },
  },
]
const receipt = makeReceipt(
  { mint: 'mint', pool: 'pool', name: 'Fixture', sources: ['fixture'], liquidity: 150000 },
  evidence,
  [at - 300, 1],
  'demo',
  at,
)
const candles: Candle[] = Array.from({ length: 288 }, (_, i) => [at + i * 300, 1])
function setup(live = false): { ledger: Ledger; id: string } {
  const ledger = new Ledger(':memory:')
  const id = ledger.insert(live ? { ...receipt, mode: 'live' } : receipt, 1000000)
  ledger.confirm(id, at, live ? 'fixture-commitment' : null)
  return { ledger, id }
}
test('canonical commitment covers evidence, forecast, method and claim terms', () => {
  assert.equal(digest({ b: 1, a: 2 }), digest({ a: 2, b: 1 }))
  for (const change of [
    { grade: 'D' },
    { reserve: 0 },
    { reference: [at, 10] },
    { evidence: [] },
  ]) {
    assert.notEqual(digest({ ...receipt, ...change }), digest(receipt))
  }
})
test('forecast is independent of GT Score and nested across horizons', () => {
  const changed = structuredClone(evidence)
  changed[1].fields.gt_score = 98
  assert.deepEqual(
    makeReceipt(receipt, changed, receipt.reference, 'demo', at).estimates,
    receipt.estimates,
  )
  assert.ok(receipt.estimates[6] <= receipt.estimates[24])
  assert.equal(receipt.facts[1].value, null)
  assert.equal(receipt.facts[5].value, 0)
})
test('collapse needs consecutive closes inside the horizon, including a recovered collapse', () => {
  const observed = structuredClone(candles)
  observed[80][1] = 0.3
  assert.equal(resolve(receipt, at, 24, observed, 'fixture').outcome, 'survived')
  observed[81][1] = 0.2
  assert.equal(resolve(receipt, at, 24, observed, 'fixture').match, 'loss')
  assert.equal(resolve(receipt, at, 6, observed, 'fixture').outcome, 'survived')
  observed.splice(81, 1)
  assert.equal(resolve(receipt, at, 24, observed, 'fixture').outcome, 'unresolved')
})
test('benchmark wins, ties, and absent scores', () => {
  assert.equal(resolve(receipt, at, 24, candles, 'fixture').match, 'win')
  assert.equal(resolve({ ...receipt, gt: 90 }, at, 24, candles, 'fixture').match, 'tie')
  assert.equal(resolve({ ...receipt, gt: null }, at, 24, candles, 'fixture').match, 'unmatched')
})
test('reserve capacity, deduplication, signed claim domain and deadline', () => {
  const { ledger, id } = setup(true)
  assert.throws(() => ledger.insert({ ...receipt, mint: 'other' }, 1000000), /reserve/)
  assert.throws(() => ledger.insert(receipt, 5000000))
  const key = generateKeyPairSync('ed25519')
  const wallet = bs58.encode(key.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  const sig = bs58.encode(sign(null, Buffer.from(claimMessage(id, wallet)), key.privateKey))
  assert.ok(validClaim(id, wallet, sig))
  assert.equal(validClaim('other', wallet, sig), false)
  ledger.claim(id, wallet, at + 599)
  assert.throws(() => ledger.claim(id, wallet, at + 599), /already/)
  assert.throws(() => ledger.claim(id, 'second', at + 600), /closed/)
})
test('settlement resumes after partial transfer and releases reserves', async () => {
  const { ledger, id } = setup(true)
  ledger.claim(id, 'a', at)
  ledger.claim(id, 'b', at + 10)
  const observed = structuredClone(candles)
  observed[100][1] = observed[101][1] = 0.2
  ledger.save(id, resolve(receipt, at, 24, observed, 'fixture'))
  ledger.save(id, resolve(receipt, at, 6, observed, 'fixture'))
  const entry = ledger.entry(id)!
  const paid: string[] = []
  await settle(ledger, entry, async (_id, wallet) => {
    if (wallet === 'b') throw Error('RPC unavailable')
    paid.push(wallet)
    return 'first'
  })
  await settle(ledger, entry, async (_id, wallet) => {
    paid.push(wallet)
    return 'second'
  })
  await settle(ledger, entry, async () => {
    throw Error('Repeated transfer')
  })
  assert.deepEqual(paid, ['a', 'b'])
  assert.deepEqual(
    ledger.entry(id)!.payments.map((p) => p.amount),
    [500000, 500000],
  )
  assert.doesNotThrow(() => ledger.insert({ ...receipt, mint: 'new' }, 1000000))
})
test('demo API exposes replay, verification, method archive and simulated settlement', async () => {
  const ledger = new Ledger(':memory:')
  await seedDemo(ledger)
  await seedDemo(ledger)
  const app = api(ledger, 'demo')
  assert.equal((await app.request('/api/ledger')).status, 200)
  const entries = ledger.entries()
  assert.equal(entries.length, 3)
  const loss = entries.find((e) => e.payments.length)!
  const proof = await (await app.request('/api/receipts/' + loss.id + '/verify')).json()
  assert.deepEqual(proof, { content: true, onchain: null })
  assert.equal(
    (await app.request('/api/receipts/' + loss.id + '/claim', { method: 'POST' })).status,
    409,
  )
})

test('ledger feed keeps pending receipts separate and removes candles from summaries', async () => {
  const { ledger, id } = setup()
  const pendingId = ledger.insert({ ...receipt, mint: 'pending' }, 2000000)
  ledger.skip('skipped', 'Missing evidence')
  ledger.save(id, resolve(receipt, at, 6, candles, 'fixture'))
  const app = api(ledger, 'demo')
  const feed = await (await app.request('/api/ledger')).json()
  const { candles: _candles, resolutionTrace: _trace, ...summary } = ledger.entry(id)!.results[0]
  assert.deepEqual(feed, {
    mode: 'demo',
    entries: [
      {
        id,
        name: receipt.name,
        mint: receipt.mint,
        grade: receipt.grade,
        estimates: receipt.estimates,
        start: at,
        version: receipt.rules.version,
        results: [summary],
      },
    ],
    pending: [
      { id: pendingId, mint: 'pending', closed: 0, reason: 'awaiting_commitment', signature: null },
    ],
    rejected: [],
    skips: [{ mint: 'skipped', reason: 'Missing evidence', at: feed.skips[0].at }],
    publications: [],
    publisher: null,
  })
  assert.equal(typeof feed.skips[0].at, 'number')
  const detail = await (await app.request('/api/receipts/' + id)).json()
  assert.deepEqual(detail, {
    ...ledger.entry(id),
    settlement: settlementSummary(ledger, ledger.entry(id)!),
  })
})

test('calibration filters both horizons by methodology version', async () => {
  const { ledger } = setup()
  const app = api(ledger, 'demo')
  for (const [version, expected] of [
    [receipt.rules.version, 1],
    ['missing', 0],
  ] as const) {
    const response = await app.request('/api/calibration?version=' + encodeURIComponent(version))
    assert.equal(response.status, 200)
    const report = await response.json()
    assert.equal(report.mode, 'demo')
    assert.deepEqual(
      report.horizons.map((h: { horizon: number; testMints: number }) => [h.horizon, h.testMints]),
      [
        [6, expected],
        [24, expected],
      ],
    )
  }
})

test('receipt routes report missing receipts and reject invalid live claim signatures', async () => {
  const { ledger, id } = setup()
  const app = api(ledger, 'live')
  for (const path of ['/api/receipts/missing', '/api/receipts/missing/verify']) {
    const response = await app.request(path)
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { error: 'Receipt unavailable' })
  }
  const response = await app.request('/api/receipts/' + id + '/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet: 'invalid', signature: 'invalid' }),
  })
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Invalid wallet signature' })
  assert.equal(ledger.entry(id)!.claims, 0)
})

test('live claim route binds the signed bytes to the wallet, receipt and half-open window', async (t) => {
  const { ledger, id } = setup(true)
  let second = at
  t.mock.method(Date, 'now', () => second * 1000)
  const app = api(ledger, 'live')
  const key = generateKeyPairSync('ed25519')
  const wallet = bs58.encode(key.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  function post(target: string, signedId = target, address = wallet): Promise<Response> {
    const message = [
      'Receipts v1 | Devnet USDC claim',
      'Receipt ' + signedId,
      'Wallet ' + wallet,
    ].join('\n')
    const signature = bs58.encode(sign(null, Buffer.from(message), key.privateKey))
    return Promise.resolve(
      app.request('/api/receipts/' + target + '/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet: address, signature }),
      }),
    )
  }
  const demo = ledger.insert({ ...receipt, mint: 'demo' }, 2000000)
  ledger.confirm(demo, at, 'fixture')
  assert.equal((await post(demo)).status, 409)
  assert.equal((await post(id, demo)).status, 400)
  assert.equal((await post(id, id, bs58.encode(Buffer.alloc(32, 1)))).status, 400)
  second = at - 1
  assert.equal((await post(id)).status, 409)
  second = at
  const accepted = await post(id)
  assert.equal(accepted.status, 201)
  assert.deepEqual(await accepted.json(), { claimed: true })
  assert.equal((await post(id)).status, 409)
  second = at + 600
  assert.deepEqual(await (await post(id)).json(), { error: 'Claim window closed' })
  assert.equal(ledger.entry(id)!.claims, 1)
})
