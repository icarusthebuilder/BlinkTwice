import assert from 'node:assert/strict'
import test from 'node:test'
import { evidenceCopy } from '../apps/web/app/features/ratings/evidence-copy'

test('rating evidence uses readable units, preserves zero and hides unknown field keys', () => {
  const copy = (field: string, value: number) => evidenceCopy({ field, value })
  assert.equal(copy('gt_score', 0), 'GeckoTerminal score was 0')
  assert.equal(copy('reserve_in_usd', 10000), 'The pool held $10,000 in liquidity')
  assert.equal(copy('scan.pool_age', 1), 'The pool was 1 hour old when rated')
  assert.equal(copy('mint_authority', 0), 'Minting was disabled')
  assert.equal(copy('unmapped.field', 42), 'View supporting evidence')
})
