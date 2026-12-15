import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Entry, Fact } from '@receipts/contracts/receipts'
import { receiptObservations } from '../apps/web/app/features/receipt/receipt-observations'

const saved: Entry = JSON.parse(readFileSync('test/fixtures/v1-receipt.json', 'utf8'))

test('v1 labels retain percentage, point and boolean semantics, including missing and zero', () => {
  const receipt = structuredClone(saved.receipt)
  const facts: Fact[] = [
    { label: 'GT Score', field: 'gt_score', value: 0, unit: 'points', source: 'info' },
    {
      label: 'Developer holdings',
      field: 'developer_holding_percentage',
      value: null,
      unit: '%',
      source: 'info',
    },
    {
      label: 'Mint authority active',
      field: 'mint_authority',
      value: 1,
      unit: 'flag',
      source: 'info',
    },
  ]
  receipt.explanation = [
    'Top ten holders',
    'Freeze authority active',
    ...facts.map((f) => f.label),
    'Archived observation',
  ]
  receipt.facts = [
    ...saved.receipt.facts.filter(
      (savedFact) => !facts.some((fact) => fact.field === savedFact.field),
    ),
    ...facts,
  ]
  assert.deepEqual(
    receiptObservations(receipt).map((row) => row.summary),
    [
      'Share held by the top ten holders · 22%',
      'Freeze authority · Inactive',
      'GT Score · 0 points',
      'Developer holdings · Unavailable',
      'Mint authority · Active',
      'Archived observation',
    ],
  )
})

test('normalized developer score and trading fraction keep exact inputs and scale', () => {
  const receipt = structuredClone(saved.receipt)
  const developer = receipt.facts.find((f) => f.field === 'developer_holding_percentage')!
  const trades = receipt.facts.filter((f) => f.unit === 'trades')
  for (const fact of trades) fact.value = 0
  const factors = [
    {
      id: 'developer_holdings',
      value: 0.1,
      inputs: [developer],
      missing: null,
      labels: [developer.label],
    },
    {
      id: 'sell_fraction',
      value: null,
      inputs: trades,
      missing: 'no_trades' as const,
      labels: trades.map((f) => f.label),
    },
  ]
  receipt.forecastTrace = { factors, observedCount: 1, mean: 0.1 }
  receipt.explanationCitations = factors.map(({ id, inputs }) => ({
    factorId: id,
    inputs: inputs.map(({ source, field }) => ({ source, field })),
  }))
  const [holdings, activity] = receiptObservations(receipt)
  assert.equal(holdings.summary, 'Developer holdings · 2%')
  assert.equal(holdings.modelValue, 0.1)
  assert.equal(activity.summary, 'Hourly trading · 0 buys, 0 sells')
  assert.equal(activity.modelValue, null)
  receipt.facts = receipt.facts.filter((f) => f.field !== 'transactions.h1.sells')
  const missing = receiptObservations(receipt)[1]
  assert.equal(missing.summary, 'Hourly trading · Unavailable')
  assert.equal(missing.inputs.find((f) => f.field === 'transactions.h1.sells')?.value, null)
})
