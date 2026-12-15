import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { Ledger } from '@receipts/engine/ledger'
import { codexCommand } from '@receipts/engine/v2/codex-analyst'
import { analyzeEvidence, configuredAnalyst } from '@receipts/engine/v2/rating-analyst'
import type { RatingEvidence } from '@receipts/engine/v2/rating-evidence'
import { renderSummary } from '@receipts/engine/v2/rating-rules'
import { rateSelectedPool, replayRating } from '@receipts/engine/v2/rating-store'

const fixture = JSON.parse(
  readFileSync(new URL('../apps/agent/fixtures/v2-rating.json', import.meta.url), 'utf8'),
)
const evidence: RatingEvidence[] = fixture.record.evidence
const holders = evidence.find((e) => e.tool === 'get_token_info')!
const pool = evidence.find((e) => e.tool === 'get_pools')!
const claims = [
  { ...holders.fields[0], evidenceId: holders.id },
  { ...pool.fields[0], evidenceId: pool.id },
]
const candidate = { p6h: 0.1, p24h: 0.3, grade: 'BBB', claims, summary: renderSummary(claims) }
const fake = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))

function withCodex<T>(mode: string, action: () => Promise<T>): Promise<T> {
  const saved = { ...process.env }
  Object.assign(process.env, {
    ANALYST_BACKEND: 'codex',
    CODEX_COMMAND: `"${process.execPath}" "${fake}"`,
    CODEX_MODEL: 'test-model',
    CODEX_TIMEOUT_MS: '1500',
    FAKE_CODEX_MODE: mode,
    FAKE_CODEX_REPLY: JSON.stringify(candidate),
  })
  return action().finally(() => {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
    Object.assign(process.env, saved)
  })
}

test('CODEX_COMMAND splits on whitespace and substitutes the work directory', () => {
  assert.deepEqual(codexCommand('/tmp/w', 'docker run --rm -i -v {work}:/work -w /work image'), [
    'docker', 'run', '--rm', '-i', '-v', '/tmp/w:/work', '-w', '/work', 'image',
  ])
  assert.throws(() => codexCommand('/tmp/w', '  '))
})

test('Codex rates from preloaded evidence and may cite any frozen source', async () => {
  await withCodex('ok', async () => {
    const result = await analyzeEvidence(evidence, configuredAnalyst())
    assert.equal(result.path, 'codex')
    assert.equal(result.model, 'test-model')
    assert.deepEqual(result.rating, candidate)
    assert.equal(result.corrections, 0)
    assert.equal(result.calls.length, evidence.filter((e) => e.tool !== 'eligibility').length)
  })
})

test('Codex gets one correction, then failures fall back deterministically', async () => {
  await withCodex('correct-once', async () => {
    const result = await analyzeEvidence(evidence, configuredAnalyst())
    assert.equal(result.path, 'codex')
    assert.equal(result.corrections, 1)
  })
  for (const [mode, reason] of [
    ['garbage', 'invalid_rating'],
    ['fail', 'provider_failure'],
    ['hang', 'provider_failure'],
  ])
    await withCodex(mode, async () => {
      const result = await analyzeEvidence(evidence, configuredAnalyst())
      assert.equal(result.path, 'fallback')
      assert.equal(result.reason, reason)
    })
})

test('a stored Codex rating replays with its provenance', async () => {
  const ledger = new Ledger(':memory:')
  try {
    ledger.db
      .prepare('INSERT INTO eligibility_decisions VALUES(?,?)')
      .run(fixture.record.scan, JSON.stringify(fixture.scan))
    const { scan, pool: pinned, cutoff } = fixture.record
    const market = {
      async get() {
        return { attributes: { holders: { distribution_percentage: { top_10: 31 } } } }
      },
    }
    await withCodex('cite', async () => {
      const id = await rateSelectedPool(ledger, scan, pinned, market, {
        clock: () => cutoff,
        session: configuredAnalyst(),
      })
      const record = replayRating(ledger.db, id)
      assert.equal(record.path, 'codex')
      assert.equal(record.model, 'test-model')
    })
  } finally {
    ledger.db.close()
  }
})
