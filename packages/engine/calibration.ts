import type { Entry, Horizon } from './domain'

// Each mint has one original receipt. Fixed forecasts need no fitting on the evaluation cohort.
export function forwardEvaluation(entries: Entry[], horizon: Horizon): object {
  const sorted = entries
    .filter((e) => e.start !== null)
    .sort((a, b) => a.start! - b.start! || a.id.localeCompare(b.id, 'en'))
  const cut = Math.floor(sorted.length * 0.7)
  const heldOut = sorted.slice(cut)
  const bins = Array.from({ length: 5 }, (_, i) => ({
    lower: i / 5,
    upper: (i + 1) / 5,
    count: 0,
    predictedSum: 0,
    collapsed: 0,
  }))
  let squaredError = 0
  let count = 0
  for (const e of heldOut) {
    const result = e.results.find((r) => r.horizon === horizon)
    if (!result || result.brier === null) continue
    const probability = e.receipt.estimates[horizon]
    const bin = bins[Math.min(4, Math.floor(probability * 5))]
    bin.count++
    bin.predictedSum += probability
    bin.collapsed += Number(result.outcome === 'collapse')
    squaredError += result.brier
    count++
  }
  return {
    horizon,
    earliestTestReceipt: heldOut[0]?.start ?? null,
    developmentMints: cut,
    testMints: heldOut.length,
    scored: count,
    brier: count ? squaredError / count : null,
    bins: bins.map((b) => ({
      from: b.lower,
      to: b.upper,
      count: b.count,
      meanEstimate: b.count ? b.predictedSum / b.count : null,
      observedFrequency: b.count ? b.collapsed / b.count : null,
    })),
  }
}
