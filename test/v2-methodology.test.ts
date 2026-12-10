import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveWindow, type PoolWindow } from '@receipts/engine/v2/resolution'
import { gradeForecast, scoreHorizon } from '@receipts/engine/v2/scoring'

function observedDay(): PoolWindow {
  return {
    commitmentTime: 7,
    referencePriceUsd: 2.3,
    referenceReserveUsd: 1000,
    candleLows: Array.from({ length: 287 }, (_, i) => ({ opening: (i + 1) * 300, lowUsd: 2 })),
    reserveSamples: Array.from({ length: 48 }, (_, i) => ({
      dueAt: 7 + (i + 1) * 1800,
      reserveUsd: 900,
    })),
  }
}

const forecast = { probabilities: { 6: 0.1, 24: 0.4 }, gtScore: 20 }
const collapse = { horizon: 24, outcome: 'collapse' } as const

test('v2 excludes partial candles and accepts a reserve breach at the exact 24h endpoint', () => {
  const day = observedDay()
  const window = {
    ...day,
    candleLows: [...day.candleLows, { opening: 0, lowUsd: 0 }, { opening: 86400, lowUsd: 0 }],
    reserveSamples: [...day.reserveSamples.slice(0, -1), { dueAt: 86407, reserveUsd: 200 }],
  }
  assert.equal(resolveWindow(window, 6).outcome, 'survived')
  const result = resolveWindow(window, 24)
  assert.equal(result.outcome, 'collapse')
  assert.deepEqual(result.breach, {
    source: 'reserve',
    observedUsd: 200,
    timestamp: 86407,
    thresholdUsd: '200',
  })
  assert.deepEqual(
    scoreHorizon(forecast, result, 3),
    scoreHorizon(forecast, resolveWindow(JSON.parse(JSON.stringify(window)), 24), 3),
  )
})

test('v2 price low at exactly one fifth proves collapse despite incomplete reserve and candle coverage', () => {
  const day = observedDay()
  const missingPool = { dueAt: 1807, reserveUsd: null }
  const window = {
    ...day,
    candleLows: [{ opening: 300, lowUsd: 0.46 }],
    reserveSamples: [missingPool],
  }
  const result = resolveWindow(window, 6)
  assert.equal(result.outcome, 'collapse')
  assert.deepEqual(result.breach, {
    source: 'candleLow',
    observedUsd: 0.46,
    thresholdUsd: '0.46',
    timestamp: 300,
  })
  assert.equal(result.missingReserveSlots.length, 12)
  assert.equal(result.missingCandleOpenings.length, 70)
  assert.equal(
    resolveWindow({ ...window, candleLows: [{ opening: 300, lowUsd: 0.460001 }] }, 6).outcome,
    'unresolved',
  )
})

test('v2 requires both coverage series for survival, including when the provider returns 404', () => {
  const day = observedDay()
  const missing = resolveWindow(
    { ...day, reserveSamples: [{ dueAt: 1807, reserveUsd: null }, ...day.reserveSamples.slice(1)] },
    6,
  )
  assert.equal(missing.outcome, 'unresolved')
  assert.deepEqual(missing.missingReserveSlots, [1807])
  const priceGap = resolveWindow({ ...day, candleLows: day.candleLows.slice(1) }, 6)
  assert.equal(priceGap.outcome, 'unresolved')
  assert.deepEqual(priceGap.missingCandleOpenings, [300])
  assert.equal(resolveWindow(day, 24).outcome, 'survived')
  assert.throws(
    () =>
      resolveWindow({ ...day, candleLows: [...day.candleLows, { opening: 300, lowUsd: 0 }] }, 6),
    /Conflicting/,
  )
})

test('v2 applies exclusive grade boundaries and clamps its GT benchmark at both ends', () => {
  const boundaries = [0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 1]
  assert.deepEqual(boundaries.map(gradeForecast), [
    'AAA',
    'AA',
    'A',
    'BBB',
    'BB',
    'B',
    'CCC',
    'D',
    'D',
  ])
  for (const [gtScore, expected] of [
    [0, 0.98],
    [100, 0.02],
    [20.3, 0.797],
  ])
    assert.equal(scoreHorizon({ ...forecast, gtScore }, collapse, 1).benchmarkProbability, expected)
})

test('v2 settles the worked example in integer micro-USDC, including unclaimed and rounding cases', () => {
  const score = scoreHorizon(forecast, collapse, 3)
  assert.equal(score.agentBrier, 0.36)
  assert.equal(score.benchmarkBrier, 0.04)
  assert.deepEqual(score.entitlement, {
    status: 'allocated',
    poolMicros: 320000,
    perClaimantMicros: 106666,
    dustMicros: 2,
  })
  const unclaimed = scoreHorizon(forecast, collapse, 0).entitlement
  assert.deepEqual(unclaimed, {
    status: 'unclaimed',
    poolMicros: 320000,
    perClaimantMicros: 0,
    dustMicros: 0,
  })
  const fractional = { ...forecast, probabilities: { 6: 0.3999999, 24: 0.4 } }
  assert.equal(
    scoreHorizon(fractional, { ...collapse, horizon: 6 }, 1).entitlement.poolMicros,
    320000,
  )
})

test('v2 distinguishes a win, tie and unresolved horizon from a positive entitlement', () => {
  const win = scoreHorizon(forecast, { horizon: 6, outcome: 'survived' }, 3)
  assert.equal(win.agentBrier, 0.01)
  assert.equal(win.entitlement.status, 'agentCredit')
  const tie = scoreHorizon({ ...forecast, gtScore: 60 }, collapse, 3)
  assert.equal(tie.agentBrier, tie.benchmarkBrier)
  assert.equal(tie.entitlement.poolMicros, 0)
  const unknown = scoreHorizon(forecast, { ...collapse, outcome: 'unresolved' }, 3)
  assert.equal(unknown.entitlement.status, 'unresolved')
  assert.equal(unknown.agentBrier, null)
  assert.equal(unknown.benchmarkBrier, null)
})

test('v2 rejects invalid reference values, probabilities, GT scores and claimant counts', () => {
  const day = observedDay()
  for (const invalid of [0, -1, NaN, Infinity]) {
    assert.throws(() => resolveWindow({ ...day, referencePriceUsd: invalid }, 6))
    assert.throws(() => resolveWindow({ ...day, referenceReserveUsd: invalid }, 6))
  }
  for (const invalid of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(() => gradeForecast(invalid))
    assert.throws(() =>
      scoreHorizon({ ...forecast, probabilities: { 6: invalid, 24: 0.4 } }, collapse, 1),
    )
  }
  for (const invalid of [-1, 101, NaN, Infinity])
    assert.throws(() => scoreHorizon({ ...forecast, gtScore: invalid }, collapse, 1))
  for (const invalid of [-1, 0.5, NaN])
    assert.throws(() => scoreHorizon(forecast, collapse, invalid))
})
