import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Ledger } from '@receipts/engine/ledger'
import { digest } from '@receipts/engine/receipt-values'
import { analyzeEvidence, type AnalystSession } from '@receipts/engine/v2/rating-analyst'
import { freezeEvidence, type RatingEvidence } from '@receipts/engine/v2/rating-evidence'
import {
  deterministicRating,
  renderSummary,
  validatedRating,
} from '@receipts/engine/v2/rating-rules'
import { rateSelectedPool, replayRating } from '@receipts/engine/v2/rating-store'
import { readDecision } from '@receipts/engine/v2/eligibility'

const fixture = JSON.parse(
  readFileSync(new URL('../apps/agent/fixtures/v2-rating.json', import.meta.url), 'utf8'),
)
const evidence: RatingEvidence[] = fixture.record.evidence
const source = evidence.find((e) => e.tool === 'get_token_info')!
const claim = { ...source.fields[0], evidenceId: source.id }
const candidate = {
  p6h: 0.1,
  p24h: 0.3,
  grade: 'BBB',
  claims: [claim],
  summary: renderSummary([claim]),
}
const call = { id: 'tool1', name: source.tool, input: {} }
function scripted(...turns: Awaited<ReturnType<AnalystSession['next']>>[]): AnalystSession {
  return {
    model: 'scripted',
    async next() {
      const turn = turns.shift()
      if (!turn) throw Error('script finished')
      return turn
    },
  }
}
function fixtureLedger(): Ledger {
  const ledger = new Ledger(':memory:')
  ledger.db
    .prepare('INSERT INTO eligibility_decisions VALUES(?,?)')
    .run(fixture.record.scan, JSON.stringify(fixture.scan))
  return ledger
}

test('a finalized tracking window cannot receive a retrospective forecast', async () => {
  const ledger = fixtureLedger()
  try {
    const { scan, pool, mint, cutoff } = fixture.record
    ledger.db
      .prepare('INSERT INTO tracking_windows VALUES(?,?,?,?,?,?,?,?)')
      .run('started', scan, mint, pool, cutoff, cutoff, 1, 10000)
    await assert.rejects(
      rateSelectedPool(ledger, scan, pool, {
        async get() {
          assert.fail('unexpected read')
        },
      }),
      /already started/,
    )
    assert.equal(ledger.db.prepare('SELECT id FROM analyst_ratings').get(), undefined)
  } finally {
    ledger.db.close()
  }
})

test('Claude owns both probabilities and may correct an unseen citation once', async () => {
  for (const correction of [false, true]) {
    const session = scripted(
      ...(correction ? [{ candidate }] : []),
      { calls: [call] },
      { candidate },
    )
    const result = await analyzeEvidence(evidence, session)
    assert.equal(result.path, 'claude')
    assert.deepEqual(result.rating, candidate)
    assert.deepEqual(result.calls, [source.tool])
    assert.equal(result.corrections, Number(correction))
  }
})

test('schema and evidence rules reject ungrounded claims and incoherent forecasts', () => {
  for (const invalid of [
    { ...claim, field: 'invented' },
    { ...claim, evidenceId: 'invented' },
    { ...claim, unit: 'USD' },
    { ...claim, value: claim.value * 1.02 },
    { ...claim, evidenceId: evidence.find((e) => e.issue)!.id },
  ])
    assert.throws(
      () => validatedRating({ ...candidate, claims: [invalid] }, evidence),
      /invalid_citation/,
    )
  for (const change of [
    { p6h: 0.9 },
    { p24h: Infinity },
    { p6h: -0.1 },
    { grade: 'D' },
    { summary: 'Extra fact' },
    { claims: [] },
  ])
    assert.throws(() => validatedRating({ ...candidate, ...change }, evidence))
  const rounded = { ...claim, value: claim.value * 1.009 }
  assert.doesNotThrow(() =>
    validatedRating(
      { ...candidate, claims: [rounded], summary: renderSummary([rounded]) },
      evidence,
    ),
  )
  const zero = {
    ...source.fields.find((f) => f.value === 0)!,
    evidenceId: source.id,
    value: 0.000001,
  }
  assert.throws(
    () => validatedRating({ ...candidate, claims: [zero] }, evidence),
    /invalid_citation/,
  )
})

test('bounded correction, tool and provider failures all yield the reproducible fallback', async () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...call, id: String(i) }))
  const cases = [
    [null, 'no_api_key'],
    [scripted(), 'provider_failure'],
    [scripted({ candidate: null }, { candidate: null }), 'invalid_rating'],
    [scripted({ calls: twelve }, { candidate: null }, { calls: [call] }), 'tool_budget'],
    [scripted({ calls: [{ ...call, input: { mint: 'other' } }] }), 'invalid_tool'],
  ] as const
  for (const [session, reason] of cases) {
    const result = await analyzeEvidence(evidence, session)
    assert.equal(result.reason, reason)
    assert.deepEqual(result.rating, deterministicRating(evidence).rating)
    assert.deepEqual(result.contributions, fixture.record.contributions)
  }
})

test('collection keeps unavailable data and filters future rows before deriving measurements', async () => {
  const ledger = fixtureLedger()
  try {
    const input = readDecision(ledger.db, fixture.record.scan).decisions[0].input
    const at = input.at
    const market = {
      async get(path: string) {
        if (path.includes('/ohlcv/'))
          return {
            attributes: {
              ohlcv_list: [
                [at - 300, 1, 1, 2, 1, 1],
                [at, 1, 1, 0, 1, 1],
              ],
            },
          }
        if (path.endsWith('/trades'))
          return [1, -1].map((offset) => ({
            attributes: {
              kind: 'sell',
              block_timestamp: new Date((at + offset) * 1000).toISOString(),
              volume_in_usd: offset > 0 ? 100 : 2,
            },
          }))
        if (path.includes('holders_chart'))
          return {
            attributes: {
              token_holders_list: [
                [new Date((at - 1) * 1000).toISOString(), 10],
                [new Date(at * 1000).toISOString(), 20],
                [new Date((at + 1) * 1000).toISOString(), 200],
              ],
            },
          }
        throw Error()
      },
    }
    const frozen = await freezeEvidence(input, market, () => at)
    const value = (tool: string) => frozen.evidence.find((e) => e.tool === tool)!.fields[0]?.value
    assert.equal(value('get_pool_ohlcv'), 2)
    assert.equal(value('get_pool_trades'), 2)
    assert.equal(value('get_holders_chart'), 100)
    assert.equal(value('get_token_info'), undefined)
  } finally {
    ledger.db.close()
  }
})

test('persisted decisions replay without inference and retries reuse the same rating', async () => {
  const ledger = fixtureLedger()
  try {
    const { scan, pool, cutoff } = fixture.record
    let reads = 0
    const market = {
      async get() {
        reads++
        return { attributes: { holders: { distribution_percentage: { top_10: claim.value } } } }
      },
    }
    const session: AnalystSession = {
      model: 'scripted',
      async next(feedback) {
        if ('evidence' in feedback) return { calls: [call, { ...call, id: 'repeat' }] }
        if (!('results' in feedback)) throw Error()
        const observation = JSON.parse(String(feedback.results[0].content))
        const citation = { ...claim, evidenceId: observation.id }
        return {
          candidate: { ...candidate, claims: [citation], summary: renderSummary([citation]) },
        }
      },
    }
    const run = () => rateSelectedPool(ledger, scan, pool, market, { clock: () => cutoff, session })
    const [id, concurrent] = await Promise.all([run(), run()])
    assert.equal(id, concurrent)
    assert.equal(replayRating(ledger.db, id).path, 'claude')
    const initialReads = reads
    assert.equal(await run(), id)
    assert.equal(reads, initialReads)
    const record = replayRating(ledger.db, id)
    record.evidence[0].at = cutoff + 1
    ledger.db.prepare('UPDATE analyst_ratings SET body=?').run(JSON.stringify(record))
    assert.throws(() => replayRating(ledger.db, id), /mismatch/)
    const observation = record.evidence.find((e) => e.tool === 'get_token_info')!
    record.evidence[0] = evidence[0]
    observation.at = cutoff + 1
    const { id: ignored, ...body } = observation
    observation.id = digest(body)
    const alteredId = digest(record)
    ledger.db
      .prepare('UPDATE analyst_ratings SET id=?,body=?')
      .run(alteredId, JSON.stringify(record))
    assert.throws(() => replayRating(ledger.db, alteredId), /Invalid frozen evidence/)
  } finally {
    ledger.db.close()
  }
})
