import test from 'node:test'
import assert from 'node:assert/strict'
import { Ledger } from '@receipts/engine/ledger'
import { api } from './nitro-http'
import { readTrackRecord } from '@receipts/engine/v2/track-record'

test('track record uses the full finalized cohort and counts signed transfers once', async () => {
  const ledger = new Ledger(':memory:')
  const db = ledger.db
  try {
    db.prepare('INSERT INTO eligibility_decisions VALUES (?,?)').run('scan', '{}')
    function issue(id: string, p: number, signature: string | null = id, start = 0): void {
      const rating = { p6h: p, p24h: 1, grade: 'D' }
      db.prepare('INSERT INTO analyst_ratings VALUES (?,?,?,?)').run(
        id,
        'scan',
        id,
        JSON.stringify({ rating }),
      )
      db.prepare(
        'INSERT INTO issued_ratings(id,rating,body,status,start,signature) VALUES (?,?,?,?,?,?)',
      ).run(id, id, '{}', 'open', start, signature)
    }
    function settle(
      id: string,
      outcome: string,
      agent: number | null,
      benchmark: number | null,
    ): void {
      const body = JSON.stringify({
        result: { outcome },
        score: { agentBrier: agent, benchmarkBrier: benchmark },
      })
      db.prepare('INSERT INTO rating_horizons VALUES (?,6,0,?,?)').run(
        id,
        body,
        Number(outcome !== 'unresolved'),
      )
    }
    const empty = readTrackRecord(db, 6)
    assert.equal(empty.skill, null)
    assert.equal(empty.agent, null)
    assert.equal(empty.benchmark, null)
    issue('win', 1)
    settle('win', 'collapse', 0, 0.25)
    issue('tie', 0.1)
    settle('tie', 'survived', 0.01, 0.01)
    issue('loss', 0, 'signed', 86400)
    settle('loss', 'collapse', 1, 0.25)
    issue('gap', 0)
    settle('gap', 'unresolved', null, null)
    issue('unsigned', 0, null)
    for (let i = 0; i < 101; i++) issue('pending-' + i, 0)
    for (const [wallet, signature] of [
      ['a', 'sig1'],
      ['b', 'sig2'],
      ['c', null],
    ]) {
      db.prepare("INSERT INTO rating_claims VALUES ('loss',?,0,'claim')").run(wallet!)
      db.prepare(
        "INSERT INTO rating_payments(id,horizon,wallet,amount,signature) VALUES ('loss',6,?,25,?)",
      ).run(wallet!, signature)
    }
    const record = readTrackRecord(db, 6)
    assert.deepEqual(record.counts, { rated: 105, scored: 3, unresolved: 1, pending: 101 })
    assert.deepEqual(record.comparison, { wins: 1, ties: 1, losses: 1 })
    assert.equal(record.paidMicros, 50)
    assert.equal(record.agent, 1.01 / 3)
    assert.equal(record.benchmark, 0.17)
    assert.ok(Math.abs(record.skill! - (1 - 1.01 / 0.51)) < 1e-12)
    assert.deepEqual(
      record.daily.map((day) => [day.day, day.n, day.agent]),
      [
        ['1970-01-01', 2, 0.005],
        ['1970-01-02', 1, 1],
      ],
    )
    assert.deepEqual(
      record.calibration.map((bin) => bin.observed),
      [1, 0, null, null, null, null, null, null, null, 1],
    )
    assert.equal(record.calibration[9].meanProbability, 1)
    assert.deepEqual(record.grades.at(-1), { grade: 'D', n: 3, collapsed: 2, observed: 2 / 3 })
    assert.deepEqual(record.misses, [{ id: 'loss', agent: 1, benchmark: 0.25, excess: 0.75 }])
    const routes = api(ledger, 'demo')
    const path = '/api/ratings/track-record'
    const other = await (await routes.request(path)).json()
    assert.equal(other.horizon, 24)
    assert.equal(other.counts.pending, 105)
    assert.equal(other.paidMicros, 0)
    assert.equal((await routes.request(path + '?horizon=12h')).status, 400)
    for (let i = 0; i < 12; i++) {
      const id = 'extra-' + String(i).padStart(2, '0')
      issue(id, 0)
      settle(id, 'collapse', 1, 0)
    }
    assert.deepEqual(
      readTrackRecord(db, 6).misses.map((miss) => miss.id),
      Array.from({ length: 10 }, (_, i) => 'extra-0' + i),
    )
    db.prepare("DELETE FROM rating_horizons WHERE id IN ('tie','win')").run()
    db.prepare(
      "UPDATE rating_horizons SET result=json_set(result,'$.score.benchmarkBrier',0) WHERE id='loss'",
    ).run()
    assert.equal(readTrackRecord(db, 6).skill, null)
  } finally {
    db.close()
  }
})
