import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { observeForecastInputs } from '@receipts/engine/forecast-inputs'

const cases = JSON.parse(
  readFileSync(new URL('./fixtures/alpha-signals.json', import.meta.url), 'utf8'),
) as {
  name: string
  fields: Record<string, unknown>
  expected: Record<string, number>
}[]
for (const fixture of cases)
  test('AlphaInspector feature parity: ' + fixture.name, () => {
    const facts = Object.values(
      observeForecastInputs(
        { pool: 'fixture', mint: 'fixture' },
        [{ path: '/fixture/tokens/fixture/info', fields: fixture.fields, at: 0, available: true }],
        'demo',
      ),
    )
    const names = ['top10_pct_gt', 'dev_holding_pct', 'gt_mint_auth', 'gt_freeze_auth', 'gt_score']
    const indexes = [1, 2, 5, 6, 7]
    for (const [i, name] of names.entries()) {
      const expected = fixture.expected[name]
      const actual = facts[indexes[i]].value
      assert.equal(actual === null ? -1 : Math.round(actual * 100) / 100, expected, name)
    }
  })
