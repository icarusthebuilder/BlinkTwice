import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateKeyPairSync, sign } from 'node:crypto'
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { Ledger, outstandingReserve } from '@receipts/engine/ledger'
import type { Entry } from '@receipts/engine/domain'
import { ReceiptIssuer } from '@receipts/engine/issuance'
import { verifyCommitment, type Commitment } from '@receipts/engine/commitment-proof'
import { clockMarket, demoStart as start } from '@receipts/engine/demo/rating-market'
import { MainnetFixture } from '@receipts/engine/demo/mainnet-fixture'
import { payDevnetClaim } from '@receipts/engine/payout'
import { DevnetFixture } from './devnet-fixture'
import { api } from './nitro-http'
import { discoveryPaths } from '@receipts/engine/v2/eligibility'
import { RatingWorker } from '@receipts/engine/v2/lifecycle-worker'
import { TrackingWorker } from '@receipts/engine/v2/tracking-worker'
import { prepareReceipt, ratingIssuanceStore } from '@receipts/engine/v2/issued-receipt'
import { acceptClaim } from '@receipts/engine/v2/rating-claims'
import { claimBytes } from '@receipts/contracts/claim-message'

function claimant() {
  const keys = generateKeyPairSync('ed25519')
  const wallet = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  return (id: string) => ({
    wallet,
    signature: bs58.encode(sign(null, claimBytes(id, wallet), keys.privateKey)),
  })
}

test('offline walkthrough: simulated mainnet memo, signed HTTP claim and independently reconciled devnet transfers', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'receipts-v2-'))
  const path = join(dir, 'ledger.sqlite')
  let ledger = new Ledger(path)
  let at = start,
    available = 2_000_000
  const clock = () => at
  const market = clockMarket(clock)
  const rpc = new MainnetFixture(Keypair.generate(), clock)
  const treasury = Keypair.generate()
  const dev = new Map<string, DevnetFixture>()
  const chains = () => ({
    publisher: rpc.publisher,
    balance: async () => available,
    ratingIssuer: new ReceiptIssuer(ledger, rpc, rpc.publisher, clock, ratingIssuanceStore(ledger)),
    verify: (proof: Commitment) => verifyCommitment(rpc, rpc.publisher.publicKey.toBase58(), proof),
    pay: async (key: string, wallet: string, amount: number) => {
      const fixture = dev.get(key) ?? new DevnetFixture()
      dev.set(key, fixture)
      return payDevnetClaim(ledger, fixture, treasury, key, wallet, amount)
    },
  })
  const worker = () => new RatingWorker(ledger, market, chains(), clock, null)
  const routes = () => {
    const verifier = chains()
    return api(ledger, 'live', {
      verifier,
      clock,
      publisher: rpc.publisher.publicKey.toBase58(),
    })
  }
  const read = async (path: string) => (await routes().request('/api/ratings' + path)).json()
  try {
    const legacy: Entry = JSON.parse(
      readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
    )
    ledger.insert(legacy.receipt, legacy.receipt.reserve)
    await worker().scan()
    assert.equal(ledger.db.prepare('SELECT id FROM tracking_windows').get(), undefined)
    available += legacy.receipt.reserve
    const rating = String(ledger.db.prepare('SELECT id FROM analyst_ratings').get()!.id)
    await assert.rejects(
      prepareReceipt(
        ledger,
        rating,
        market,
        async () => {
          at += 301
          return available
        },
        clock,
      ),
      /Stale/,
    )
    at = start
    await Promise.all([worker().scan(), worker().scan()])
    const list = await read('')
    assert.equal(list.items.length, 1)
    const id = list.items[0].id
    assert.equal(list.items[0].status, 'open')
    const countEvents = (event: string, transition: string) =>
      ledger.db
        .prepare('SELECT count(*) AS n FROM feed_events WHERE event=? AND transition=?')
        .get(event, transition)?.n
    assert.equal(countEvents('rating.created', id), 1)
    assert.equal(outstandingReserve(ledger.db), available)
    assert.equal((await read('/' + id + '/verify')).onchain, true)
    const signed = claimant()(id)
    const post = (body: typeof signed) =>
      routes().request('/api/ratings/' + id + '/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    assert.equal((await post({ ...signed, signature: 'invalid' })).status, 400)
    assert.equal((await post(signed)).status, 201)
    assert.equal((await post(signed)).status, 409)
    at = start + 1800
    assert.equal((await post(claimant()(id))).status, 410)
    for (const h of [6, 24]) {
      at = start + h * 3600
      await worker().reconcile()
      const unresolved = (await read('/' + id)).horizons.find(
        (r: { horizon: number }) => r.horizon === h,
      )
      assert.equal(unresolved.settlement.result.outcome, h === 6 ? 'unresolved' : 'collapse')
      await new TrackingWorker(ledger, market, clock).tick()
      await worker().reconcile()
      const transfer = dev.get(id + '/' + h)!
      const payoutKey = [id, h, signed.wallet].join('/')
      assert.equal(countEvents('payout.sent', payoutKey), 0)
      assert.equal(countEvents('rating.resolved', id + '/' + h), 1)
      transfer.finalize(transfer.submissions[0])
      const sent = transfer.submissions.length
      ledger.db.close()
      ledger = new Ledger(path)
      await worker().reconcile()
      await worker().reconcile()
      assert.equal(countEvents('payout.sent', payoutKey), 1)
      assert.equal(countEvents('rating.resolved', id + '/' + h), 1)
      const detail = await read('/' + id)
      const paid = detail.payments.find((p: { horizon: number }) => p.horizon === h)
      assert.ok(paid.signature && paid.amountMicros > 0)
      assert.equal(transfer.submissions.length, sent)
      assert.equal(
        detail.horizons.find((r: { horizon: number }) => r.horizon === h).lockedMicros,
        0,
      )
      if (h === 6) assert.equal(detail.horizons[1].settlement, null)
      t.diagnostic(
        'Simulated ' +
          h +
          'h collapse. Paid ' +
          paid.amountMicros +
          ' micro-USDC to one signed claimant.',
      )
    }
    assert.equal((await read('/' + id)).status, 'settled')
    assert.equal(outstandingReserve(ledger.db), legacy.receipt.reserve)
    assert.deepEqual(ledger.entries()[0].receipt, legacy.receipt)
  } finally {
    ledger.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rejected memo and unsigned expiry release both horizon stakes and mint reservation', async () => {
  for (const wrongMemo of [true, false]) {
    const ledger = new Ledger(':memory:')
    try {
      let at = start
      const clock = () => at
      const rpc = new MainnetFixture(Keypair.generate(), clock, wrongMemo)
      const issuer = new ReceiptIssuer(
        ledger,
        rpc,
        rpc.publisher,
        clock,
        ratingIssuanceStore(ledger),
      )
      await new RatingWorker(
        ledger,
        clockMarket(clock),
        {
          balance: async () => 2_000_000,
          pay: async () => assert.fail(),
          ratingIssuer: {
            advance: async (id, opening, preparedAt) => {
              if (!wrongMemo) at = opening + 600
              await issuer.advance(id, opening, preparedAt)
            },
          },
        },
        clock,
        null,
      ).scan()
      const row = ledger.db.prepare('SELECT status,reason FROM issued_ratings').get()
      assert.equal(row?.status, 'rejected')
      assert.equal(
        ledger.db.prepare("SELECT id FROM feed_events WHERE event='rating.created'").get(),
        undefined,
      )
      assert.equal(row?.reason, wrongMemo ? 'wrong_memo' : 'expired_before_signing')
      assert.equal(outstandingReserve(ledger.db), 0)
      assert.equal(ledger.db.prepare('SELECT id FROM tracking_windows').get(), undefined)
    } finally {
      ledger.db.close()
    }
  }
})

test('daily claim limit resets at UTC midnight and unclaimed horizon settlement releases its stake', async () => {
  const ledger = new Ledger(':memory:')
  const midnight = (Math.floor(start / 86400) + 1) * 86400
  let at = midnight - 1
  const clock = () => at
  let seq = 0
  const identity = claimant()
  const market = {
    async get(path: string) {
      const response = await clockMarket(clock).get(path)
      if (path === discoveryPaths[0] && Array.isArray(response) && response.length) {
        const row = response[0]
        row.relationships.base_token.data.id = 'solana_' + bs58.encode(Buffer.alloc(32, ++seq))
      }
      return response
    },
  }
  const confirmations = ratingIssuanceStore(ledger)
  const worker = new RatingWorker(
    ledger,
    market,
    {
      balance: async () => 100_000_000,
      pay: async () => 'simulated',
      ratingIssuer: {
        async advance(id) {
          confirmations.confirm(id, at, 'simulated')
        },
      },
    },
    clock,
    null,
  )
  try {
    for (let i = 0; i < 22; i++) await worker.scan()
    const ids = ledger.db
      .prepare('SELECT id FROM issued_ratings ORDER BY rowid')
      .all()
      .map((row) => String(row.id))
    assert.equal(ids.length, 22)
    const claim = (id: string) => {
      const { wallet, signature } = identity(id)
      return acceptClaim(ledger, id, wallet, signature, clock)
    }
    for (const id of ids.slice(0, 20)) assert.equal(claim(id), 'ACCEPTED')
    assert.equal(claim(ids[20]), 'DAILY_LIMIT')
    at = midnight
    assert.equal(claim(ids[20]), 'ACCEPTED')
    at += 21600
    await new TrackingWorker(ledger, market, clock).tick()
    await worker.reconcile()
    const horizon = ledger.db
      .prepare('SELECT result,locked FROM rating_horizons WHERE id=? AND horizon=6')
      .get(ids[21])!
    assert.equal(JSON.parse(String(horizon.result)).score.entitlement.status, 'unclaimed')
    assert.equal(horizon.locked, 0)
    assert.equal(
      ledger.db.prepare('SELECT id FROM rating_payments WHERE id=?').get(ids[21]),
      undefined,
    )
  } finally {
    ledger.db.close()
  }
})
