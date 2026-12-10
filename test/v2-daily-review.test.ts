import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { api } from './nitro-http'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { Ledger } from '@receipts/engine/ledger'
import { digest } from '@receipts/engine/receipt-values'
import { buildRatingReview } from '@receipts/engine/v2/daily-review'
import { publishRatingReview, readRatingReview } from '@receipts/engine/v2/review-publications'

const day = '2027-01-16'
const midnight = Date.parse(day + 'T00:00:00Z') / 1000
const cutoff = midnight + 86400 + 900

function seedCohort(ledger: Ledger): void {
  const db = ledger.db
  db.prepare("INSERT INTO eligibility_decisions VALUES ('scan','{}')").run()
  for (const id of ['win', 'tie', 'loss', 'unsigned', 'gap', 'pending', 'tomorrow']) {
    db.prepare("INSERT INTO analyst_ratings VALUES (?,'scan',?,'{}')").run(id, id)
    const due = midnight + (id === 'tomorrow' ? 86400 : 0)
    db.prepare('INSERT INTO issued_ratings(id,rating,body,start,signature) VALUES(?,?,?,?,?)').run(
      id,
      id,
      JSON.stringify({ methodologyHash: 'pinned' }),
      due - 21600,
      id === 'unsigned' ? null : id,
    )
    if (id === 'pending' || id === 'tomorrow') continue
    const result = id === 'gap' ? 'unresolved' : 'collapse'
    const agentBrier = id === 'gap' ? null : Number(id === 'loss')
    const benchmarkBrier = id === 'gap' ? null : Number(id === 'win')
    db.prepare('INSERT INTO rating_horizons(id,horizon,locked,result) VALUES(?,6,0,?)').run(
      id,
      JSON.stringify({ result: { outcome: result }, score: { agentBrier, benchmarkBrier } }),
    )
  }
}

test('daily cohort uses UTC due times, includes every committed horizon and preserves zero scores', () => {
  const ledger = new Ledger(':memory:')
  try {
    const empty = buildRatingReview(ledger.db, day, 'live', cutoff)
    assert.ok(
      empty.summaries.every(
        (s) => s.scored === 0 && s.meanAgentBrier === null && s.meanBenchmarkBrier === null,
      ),
    )
    seedCohort(ledger)
    const review = buildRatingReview(ledger.db, day, 'live', cutoff)
    assert.deepEqual(
      review.results.filter((r) => r.horizon === 6).map((r) => r.receipt),
      ['gap', 'loss', 'pending', 'tie', 'win'],
    )
    assert.deepEqual(review.summaries[0], {
      horizon: 6,
      wins: 1,
      ties: 1,
      losses: 1,
      pending: 1,
      unresolved: 1,
      scored: 3,
      meanAgentBrier: 1 / 3,
      meanBenchmarkBrier: 1 / 3,
    })
    assert.equal(review.summaries[1].pending, 5)
    assert.ok(review.results.every((r) => r.methodologyHash === 'pinned'))
    ledger.db.prepare("UPDATE issued_ratings SET start=start+21600 WHERE id='win'").run()
    assert.deepEqual(
      buildRatingReview(ledger.db, '2027-01-17', 'live', cutoff + 86400)
        .results.filter((r) => r.receipt === 'win')
        .map((r) => r.horizon),
      [24],
    )
  } finally {
    ledger.db.close()
  }
})

test('failed anchor retries the frozen body after restart and late settlement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'receipts-review-'))
  const path = join(dir, 'ledger.db')
  let ledger = new Ledger(path)
  const hashes: string[] = []
  const commit = async (hash: string) => {
    hashes.push(hash)
    return { signature: 'signature', time: cutoff }
  }
  try {
    seedCohort(ledger)
    await publishRatingReview(ledger, 'live', cutoff - 1, commit)
    assert.equal(readRatingReview(ledger, day), null)
    await assert.rejects(
      publishRatingReview(ledger, 'live', cutoff, async () => {
        throw Error('offline')
      }),
      /offline/,
    )
    const frozen = readRatingReview(ledger, day)!
    assert.equal(frozen.signature, null)
    assert.equal(frozen.body.snapshotAt, cutoff)
    ledger.db.close()
    ledger = new Ledger(path)
    ledger.db
      .prepare(
        "INSERT INTO rating_horizons(id,horizon,locked,result) SELECT 'pending',6,0,result FROM rating_horizons WHERE id='win'",
      )
      .run()
    assert.equal(buildRatingReview(ledger.db, day, 'live', cutoff + 1).summaries[0].wins, 2)
    await publishRatingReview(ledger, 'live', cutoff + 1, commit)
    await publishRatingReview(ledger, 'live', cutoff + 2, commit)
    assert.deepEqual(hashes, [frozen.hash])
    assert.deepEqual(readRatingReview(ledger, day), { ...frozen, signature: 'signature' })
  } finally {
    ledger.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('demo exposes a traceable loss, simulated signature and valid review dates', async () => {
  const ledger = new Ledger(':memory:')
  try {
    const routes = api(ledger, 'demo', { verifier: await seedRatingDemo(ledger) })
    const path = '/api/ratings/reviews'
    const list = await (await routes.request(path)).json()
    assert.deepEqual(list, { mode: 'demo', days: [day] })
    const review = await (await routes.request(path + '/' + day)).json()
    assert.equal(review.hash, digest(review.body))
    assert.equal(review.signature, 'simulated-review/' + review.hash)
    const loss = review.body.results.find(
      (r: { agentBrier: number | null; benchmarkBrier: number | null }) =>
        r.agentBrier !== null && r.benchmarkBrier !== null && r.agentBrier > r.benchmarkBrier,
    )
    const rating = await (await routes.request('/api/ratings/' + loss.receipt)).json()
    assert.equal(rating.receipt.methodologyHash, loss.methodologyHash)
    assert.equal((await routes.request(path + '/2027-02-29')).status, 400)
    assert.equal((await routes.request(path + '/2028-02-29')).status, 404)
    assert.deepEqual(ledger.publications(), [])
  } finally {
    ledger.db.close()
  }
})
