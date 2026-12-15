import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { analyzeEvidence, rubric } from '@receipts/engine/v2/rating-analyst'
import { claudeCodeAnalyst } from '../packages/engine/v2/claude-code-analyst'

const { record } = JSON.parse(
  readFileSync(new URL('../apps/agent/fixtures/v2-rating.json', import.meta.url), 'utf8'),
)

test('Claude Code validates fixture evidence and records its model', async () => {
  const session = claudeCodeAnalyst(rubric, async (prompt) => {
    assert.ok(prompt.includes(record.evidence[0].id))
    return JSON.stringify({
      is_error: false,
      structured_output: record.rating,
      modelUsage: { 'fixture-model': {} },
    })
  })
  const decision = await analyzeEvidence(record.evidence, session)
  assert.equal(decision.path, 'claude')
  assert.equal(decision.model, 'fixture-model')
})

test('Claude Code accepts a schema-validated rating in the CLI result field', async () => {
  const session = claudeCodeAnalyst(rubric, async () =>
    JSON.stringify({ is_error: false, result: JSON.stringify(record.rating) }),
  )
  assert.equal((await analyzeEvidence(record.evidence, session)).path, 'claude')
})

test('Claude Code uses fallback on timeout or repeated invalid output', async () => {
  for (const reason of ['provider_failure', 'invalid_rating']) {
    const session = claudeCodeAnalyst(rubric, async () => {
      if (reason === 'provider_failure') throw Error('timeout')
      return JSON.stringify({ is_error: false, structured_output: {} })
    })
    assert.equal((await analyzeEvidence(record.evidence, session)).reason, reason)
  }
})

test(
  'authenticated sandbox produces a fixture rating',
  { skip: process.env.TEST_CLAUDE_SUBSCRIPTION !== '1' },
  async () => {
    const decision = await analyzeEvidence(record.evidence, claudeCodeAnalyst(rubric))
    assert.equal(decision.path, 'claude', String(decision.reason))
  },
)
