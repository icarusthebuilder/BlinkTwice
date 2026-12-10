import assert from 'node:assert/strict'
import test from 'node:test'
import type { RatingEvidence } from '@receipts/engine/v2/rating-evidence'
import { matchCitation } from '../apps/web/app/features/ratings/matchCitation'

test('a citation requires the frozen observation ID, field, value and unit, including zero', () => {
  const measurement = { field: 'trades', value: 0, unit: 'count' }
  const source: RatingEvidence = {
    id: 'pool-observation',
    source: '/pool',
    at: 1,
    issue: null,
    tool: 'get_pool_trades',
    fields: [measurement],
  }
  const claim = { evidenceId: source.id, ...measurement }
  assert.equal(matchCitation(claim, [source]), source)
  for (const change of [
    { evidenceId: 'missing' },
    { field: 'volume' },
    { value: 1 },
    { unit: 'USD' },
  ]) {
    assert.equal(matchCitation({ ...claim, ...change }, [source]), undefined)
  }
})
