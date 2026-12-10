import type { Entry, Receipt } from './domain'
import { citeFactors, deriveForecast } from './forecast'
import { extractFacts, forecast } from './legacy-forecast'
import { rules, legacyRules } from './methodology'
import { digest } from './receipt-values'

function check(actual: unknown, expected: unknown, label: string): void {
  if (actual === undefined || digest(actual) !== digest(expected)) throw Error(label + ' mismatch')
}

function replayLegacy(receipt: Receipt): void {
  const facts = extractFacts(receipt.evidence)
  check(receipt.facts, facts, 'Facts')
  const estimates = forecast(facts)
  check(receipt.estimates, estimates, 'Estimates')
  const band = legacyRules.gradeBands.findIndex((limit) => estimates[24] < limit)
  check(receipt.grade, legacyRules.grades[band < 0 ? 6 : band], 'Grade')
  check(
    receipt.shadow,
    { 6: (estimates[6] + 0.5) / 2, 24: (estimates[24] + 0.5) / 2 },
    'Shadow estimates',
  )
  check(receipt.gt, facts[7].value, 'GT Score')
  check(receipt.reserve, facts[7].value === null ? 0 : legacyRules.reserveMicros, 'Reserve')
  if (
    !receipt.explanation.length ||
    !receipt.explanation.every((label) =>
      facts.some((f) => f.value !== null && f.label === label && label !== 'GT Score'),
    )
  )
    throw Error('Invalid legacy explanation')
}

export function replayForecast(entry: Pick<Entry, 'id' | 'receipt'>): string {
  const { receipt } = entry
  check(entry.id, digest(receipt), 'Receipt ID')
  check(receipt.evidenceHash, digest(receipt.evidence), 'Evidence hash')
  check(receipt.methodHash, digest(receipt.rules), 'Method hash')
  if (receipt.rules.version === legacyRules.version) {
    // Early v1.0 receipts predate the five descriptive settlement and event fields.
    const earlyLegacyHash = '6c68e1ca4a5044b2927792b4ce177fead409634fd93b971fe5a8eb6c1ecb0519'
    if (receipt.methodHash !== earlyLegacyHash)
      check(receipt.rules, legacyRules, 'Legacy methodology')
    replayLegacy(receipt)
    return 'v1.0 forecast reproduced with legacy explanation labels.'
  }
  if (receipt.rules.version !== rules.version) throw Error('Unknown forecast methodology')
  check(receipt.rules, rules, 'Forecast methodology')
  const derived = deriveForecast(receipt, receipt.evidence, receipt.mode)
  for (const key of Object.keys(derived) as (keyof typeof derived)[])
    check(receipt[key], derived[key], key)
  const selection = receipt.explanationCitations?.map((c) => c.factorId) ?? []
  const cited = citeFactors(derived.forecastTrace, selection)
  check(receipt.explanationCitations, cited.explanationCitations, 'Explanation citations')
  check(receipt.explanation, cited.explanation, 'Explanation labels')
  return 'v1.1 forecast and explanation citations reproduced.'
}
