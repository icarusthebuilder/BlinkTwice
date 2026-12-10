import { z } from 'zod/v4'
import Big from 'big.js'
import { gradeForecast } from './scoring'
import type { RatingEvidence, Measurement } from './rating-evidence'

const claimSchema = z.strictObject({
  evidenceId: z.string(),
  field: z.string(),
  value: z.number(),
  unit: z.string(),
})
export const ratingSchema = z.strictObject({
  p6h: z.number(),
  p24h: z.number(),
  grade: z.string(),
  summary: z.string(),
  claims: z.array(claimSchema),
})
export type Rating = z.infer<typeof ratingSchema>
type Claim = Rating['claims'][number]

export function renderSummary(claims: Claim[]): string {
  return claims.map((c) => c.field + ' = ' + c.value + ' ' + c.unit).join('; ')
}

export function validatedRating(candidate: unknown, visible: RatingEvidence[]): Rating {
  const parsed = ratingSchema.safeParse(candidate)
  if (!parsed.success) throw Error('invalid_structure')
  const rating = parsed.data
  if (rating.p6h < 0 || rating.p24h > 1 || rating.p6h > rating.p24h) throw Error('invalid_horizons')
  if (rating.grade !== gradeForecast(rating.p24h)) throw Error('invalid_grade')
  if (!rating.claims.length || rating.claims.length > 12) throw Error('invalid_claim_count')
  for (const claim of rating.claims) {
    const source = visible.find((e) => e.id === claim.evidenceId && !e.issue)
    const fact = source?.fields.find((f) => f.field === claim.field && f.unit === claim.unit)
    if (!fact || Big(claim.value).minus(fact.value).abs().gt(Big(fact.value).abs().times('0.01')))
      throw Error('invalid_citation')
  }
  if (rating.summary !== renderSummary(rating.claims)) throw Error('unsupported_summary')
  return rating
}

export const fallbackVersion = 'hand-set-logistic-1'
export interface Contribution {
  feature: string
  logOdds: number
  citations: Claim[]
}
const clamp = (n: number): number => Math.max(-1, Math.min(1, n))

export function deterministicRating(evidence: RatingEvidence[]): {
  rating: Rating
  contributions: Contribution[]
} {
  const facts = new Map<string, Measurement & { evidenceId: string }>()
  for (const source of evidence.filter((e) => !e.issue))
    for (const field of source.fields) facts.set(field.field, { ...field, evidenceId: source.id })
  const contributions: Contribution[] = []
  function add(
    feature: string,
    keys: string[],
    weight: number,
    transform: (...values: number[]) => number,
  ): void {
    const citations = keys.map((key) => facts.get(key)).filter((c): c is Claim => !!c)
    if (citations.length !== keys.length) return
    const value = transform(...citations.map((c) => c.value))
    if (Number.isFinite(value))
      contributions.push({ feature, citations, logOdds: weight * clamp(value) })
  }
  add('concentration', ['holders.distribution_percentage.top_10'], 0.8, (n) => (n - 50) / 50)
  add('developer', ['developer_holding_percentage'], 0.7, (n) => n / 25)
  add('mint authority', ['mint_authority'], 0.5, (n) => n)
  add('freeze authority', ['freeze_authority'], 0.4, (n) => n)
  add('pool age', ['scan.pool_age'], 0.45, (n) => (24 - n) / 24)
  add(
    'reserve',
    [facts.has('reserve_in_usd') ? 'reserve_in_usd' : 'scan.reserve_in_usd'],
    0.7,
    (n) => Math.log(50000 / Math.max(1, n)),
  )
  add('GT Score', [facts.has('gt_score') ? 'gt_score' : 'scan.gt_score'], 0.8, (n) => (50 - n) / 50)
  add('holder trend', ['holder_count_change'], 0.5, (n) => -n / 50)
  add(
    'sell pressure',
    ['transactions.h1.sells', 'transactions.h1.buys'],
    0.7,
    (s, b) => (s - b) / (s + b),
  )
  const signal = contributions.reduce((sum, c) => sum + c.logOdds, 0)
  const probability = (intercept: number): number =>
    Number((1 / (1 + Math.exp(-(intercept + signal)))).toFixed(6))
  const p24h = probability(-1.35)
  const claims = [...contributions]
    .sort((a, b) => Math.abs(b.logOdds) - Math.abs(a.logOdds))
    .slice(0, 3)
    .flatMap((c) => c.citations)
  const rating = validatedRating(
    {
      p6h: probability(-2.45),
      p24h,
      grade: gradeForecast(p24h),
      claims,
      summary: renderSummary(claims),
    },
    evidence,
  )
  return { rating, contributions }
}
