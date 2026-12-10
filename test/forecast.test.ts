import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { digest, makeReceipt } from '@receipts/engine/domain'
import type { Entry, Snapshot } from '@receipts/engine/domain'
import { explain } from '@receipts/engine/analyst'
import { replayForecast } from '@receipts/engine/replay-forecast'
import { Ledger } from '@receipts/engine/ledger'
import { api } from './nitro-http'
import { seedDemo } from '@receipts/engine/demo'

const pool = { pool: 'pool', mint: 'mint', name: 'fixture', sources: ['fixture'], liquidity: 50000 }
const evidence: Snapshot[] = [
  {
    path: '/fixture/pools/pool',
    at: 300,
    available: true,
    fields: { reserve_in_usd: '50000', transactions: { h1: { buys: 3, sells: 1 } } },
  },
  {
    path: '/fixture/tokens/mint/info',
    at: 300,
    available: true,
    fields: { mint_authority: false, gt_score: 55 },
  },
]
function issue(snapshots = evidence) {
  return makeReceipt(pool, snapshots, [0, 1], 'demo', 300)
}
function replay(receipt: Entry['receipt']) {
  return replayForecast({ id: digest(receipt), receipt })
}

test('v1.1 independently reproduces estimates, grade, shadow and factor provenance', () => {
  const receipt = issue()
  assert.deepEqual(
    receipt.forecastTrace.factors.map((f) => f.value),
    [0.5, null, null, 0.25, 0, null],
  )
  assert.equal(receipt.forecastTrace.mean, 0.25)
  assert.equal(receipt.forecastTrace.observedCount, 3)
  assert.deepEqual(receipt.estimates, { 6: 0.18, 24: 0.29 })
  assert.equal(receipt.grade, 'A')
  assert.deepEqual(receipt.shadow, { 6: (0.18 + 0.5) / 2, 24: (0.29 + 0.5) / 2 })
  assert.match(replay(receipt), /citations reproduced/)
  const changed = structuredClone(evidence)
  delete changed[1].fields.gt_score
  const independent = issue(changed)
  for (const key of [
    'forecastTrace',
    'estimates',
    'shadow',
    'grade',
    'explanationCitations',
  ] as const)
    assert.deepEqual(independent[key], receipt[key])
  assert.equal(independent.reserve, 0)
})

test('round 24h before choosing its grade and deriving 6h', () => {
  const changed = structuredClone(evidence)
  changed[0].fields = { reserve_in_usd: 95243 }
  assert.deepEqual(issue(changed).estimates, { 6: 0.062, 24: 0.1 })
  assert.equal(issue(changed).grade, 'AA')
})

test('exact source binding, missing values, no trades and insufficient coverage', () => {
  const changed = structuredClone(evidence)
  changed[0].fields.transactions = { h1: { buys: 0, sells: 0 } }
  const trace = issue(changed).forecastTrace
  assert.equal(trace.observedCount, 2)
  assert.equal(trace.factors[3].missing, 'no_trades')
  assert.equal(trace.factors[4].value, 0)
  changed[0].available = false
  changed.unshift(
    { ...evidence[0], path: evidence[0].path + '/ohlcv/minute' },
    { ...evidence[1], path: '/fixture/tokens/other/info' },
  )
  assert.throws(() => issue(changed), /Insufficient observed/)
  assert.throws(() => issue([...evidence, evidence[0]]), /Ambiguous/)
})

test('AI selections cite both trade counts, invalid responses use deterministic fallback', async () => {
  const receipt = issue()
  const fallback = await explain(receipt, '')
  const request = (answer: unknown) => async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  const selected = await explain(receipt, 'fixture', request({ ids: ['sell_fraction'] }))
  assert.deepEqual(selected.explanation, ['Hourly buys', 'Hourly sells'])
  assert.deepEqual(selected.explanationCitations, [
    {
      factorId: 'sell_fraction',
      inputs: ['transactions.h1.buys', 'transactions.h1.sells'].map((field) => ({
        source: evidence[0].path,
        field,
      })),
    },
  ])
  assert.doesNotThrow(() => replay({ ...receipt, ...selected }))
  for (const answer of [
    { ids: ['sell_fraction', 'invented'] },
    { ids: ['holder_concentration'] },
    { ids: ['mint_authority', 'mint_authority'] },
    { ids: ['sell_fraction'], claim: 'invented' },
    null,
  ]) {
    assert.deepEqual(await explain(receipt, 'fixture', request(answer)), fallback)
  }
  assert.deepEqual(
    await explain(receipt, 'fixture', async () => {
      throw Error('offline')
    }),
    fallback,
  )
})

test('internally inconsistent forecasts fail with freshly recomputed hashes', () => {
  for (const mutate of [
    (r: ReturnType<typeof issue>) => {
      r.estimates[24] = 0.9
    },
    (r: ReturnType<typeof issue>) => {
      r.grade = 'D'
    },
    (r: ReturnType<typeof issue>) => {
      r.forecastTrace.factors[0].value = 1
    },
    (r: ReturnType<typeof issue>) => {
      r.explanationCitations![0].inputs = []
    },
    (r: ReturnType<typeof issue>) => {
      r.explanation = ['invented']
    },
    (r: ReturnType<typeof issue>) => {
      r.rules.forecast = 'altered'
      r.methodHash = digest(r.rules)
    },
    (r: ReturnType<typeof issue>) => {
      r.rules.version = 'future'
      r.methodHash = digest(r.rules)
    },
  ]) {
    const receipt = structuredClone(issue())
    mutate(receipt)
    assert.throws(() => replay(receipt), /mismatch|Unknown/)
  }
})

test('historical v1.0 canonical receipt survives a ledger and API round trip', async () => {
  const entry: Entry = JSON.parse(
    readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
  )
  assert.equal(entry.id, 'ecf1719d9db31714df55462bf5b432969bca1b91a3ed6aeca94418990d665a26')
  assert.equal(
    entry.receipt.methodHash,
    '62113c0888d22b3cf22f983538e5629e4f82a6634b9b65c762a23f72637edea6',
  )
  const db = new Ledger(':memory:')
  assert.equal(db.insert(entry.receipt, 1000000), entry.id)
  db.confirm(entry.id, entry.start!, null)
  const response = await api(db, 'demo').request('/api/receipts/' + entry.id)
  assert.equal(response.status, 200)
  const stored = await response.json()
  assert.deepEqual(stored.receipt, entry.receipt)
  assert.match(replayForecast(stored), /legacy explanation labels/)
})

test('early v1.0 archive recognizes only the original abbreviated methodology', () => {
  const entry: Entry = JSON.parse(
    readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
  )
  for (const key of ['settlementAsset', 'event', 'coverage', 'reference', 'payout'] as const)
    Reflect.deleteProperty(entry.receipt.rules, key)
  entry.receipt.methodHash = digest(entry.receipt.rules)
  assert.equal(
    entry.receipt.methodHash,
    '6c68e1ca4a5044b2927792b4ce177fead409634fd93b971fe5a8eb6c1ecb0519',
  )
  assert.match(replay(entry.receipt), /legacy explanation labels/)
  entry.receipt.rules.gtThreshold = 51
  entry.receipt.methodHash = digest(entry.receipt.rules)
  assert.throws(() => replay(entry.receipt), /Legacy methodology mismatch/)
})

test('offline CLI verifies a freshly issued demo download', async () => {
  const db = new Ledger(':memory:')
  await seedDemo(db)
  const response = await api(db, 'demo').request('/api/receipts/' + db.entries()[0].id)
  const dir = mkdtempSync(join(tmpdir(), 'receipts-replay-'))
  const file = join(dir, 'receipt.json')
  try {
    writeFileSync(file, await response.text())
    const output = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'apps/agent/verify.ts', file, '--forecast-only'],
      { encoding: 'utf8' },
    )
    assert.match(output, /v1.1 forecast and explanation citations reproduced/)
  } finally {
    unlinkSync(file)
    rmdirSync(dir)
  }
})
