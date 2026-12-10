import type { Entry, Horizon } from './domain'
import { digest } from './receipt-values'
import { resolve } from './resolution'

export function replayOutcomes(entry: Entry): string[] {
  const seen = new Set<Horizon>()
  return entry.results.map((result) => {
    if (entry.start === null || seen.has(result.horizon))
      throw Error('Invalid outcome horizon or start')
    seen.add(result.horizon)
    if (entry.receipt.mode === 'demo' && result.source !== 'synthetic candles')
      throw Error('Unexpected synthetic candle source')
    if (entry.receipt.mode === 'live') {
      const sinceReference = entry.start - entry.receipt.reference[0]
      if (sinceReference < 300 || sinceReference >= 600) throw Error('Invalid issuance window')
    }
    const { resolutionTrace, ...summary } = resolve(
      entry.receipt,
      entry.start,
      result.horizon,
      result.candles,
      result.source,
    )
    const legacy = result.resolutionTrace === undefined
    if (digest(legacy ? summary : { ...summary, resolutionTrace }) !== digest(result))
      throw Error('Outcome inconsistent with supplied candles')
    return (
      result.horizon +
      'h ' +
      result.outcome +
      (legacy ? ' (legacy fields only, no resolution trace)' : ' (resolution trace reproduced)')
    )
  })
}
