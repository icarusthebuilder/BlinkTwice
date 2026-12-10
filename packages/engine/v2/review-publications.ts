import type { Chains } from '../chain'
import type { Ledger } from '../ledger'
import type { Mode } from '../domain'
import { digest } from '../receipt-values'
import { publishPendingReviews } from '../publications'
import { buildRatingReview, type RatingReview } from './daily-review'

const prefix = 'v2-review/'

export async function publishRatingReview(
  ledger: Ledger,
  mode: Mode,
  at: number,
  commit: Chains['commit'],
): Promise<void> {
  if (at % 86400 >= 15 * 60) {
    const day = new Date((at - 86400) * 1000).toISOString().slice(0, 10)
    const id = prefix + day
    ledger.atomic(() => {
      if (ledger.db.prepare('SELECT 1 FROM publications WHERE id=?').get(id)) return
      const review = buildRatingReview(ledger.db, day, mode, at)
      ledger.db
        .prepare('INSERT INTO publications(id,body) VALUES(?,?)')
        .run(id, JSON.stringify(review))
    })
  }
  await publishPendingReviews(ledger, prefix, commit)
}

export function ratingReviewDays(ledger: Ledger): string[] {
  return ledger.db
    .prepare('SELECT id FROM publications WHERE id LIKE ? ORDER BY id DESC')
    .all(prefix + '%')
    .map((row) => String(row.id).slice(prefix.length))
}

export function readRatingReview(
  ledger: Ledger,
  day: string,
): { body: RatingReview; hash: string; signature: string | null } | null {
  const row = ledger.db
    .prepare('SELECT body,signature FROM publications WHERE id=?')
    .get(prefix + day)
  if (!row) return null
  const body: RatingReview = JSON.parse(String(row.body))
  return { body, hash: digest(body), signature: row.signature as string | null }
}
