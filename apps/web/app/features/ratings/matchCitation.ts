import type { RatingDetail, RatingSummary } from '../../api/ratings'

type Evidence = RatingDetail['analyst']['evidence'][number]

export function matchCitation(
  claim: RatingSummary['reasons'][number],
  evidence: Evidence[],
): Evidence | undefined {
  return evidence.find(
    (source) =>
      source.id === claim.evidenceId &&
      source.fields.some(
        (measurement) =>
          measurement.field === claim.field &&
          measurement.unit === claim.unit &&
          measurement.value === claim.value,
      ),
  )
}
