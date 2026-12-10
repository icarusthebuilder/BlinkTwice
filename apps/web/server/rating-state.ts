import type { RatingDetail } from '@receipts/contracts/rating-api'
import type { DatabaseSync } from 'node:sqlite'

export function readRatingState(db: DatabaseSync, id: string) {
  return db
    .prepare('SELECT status,start,signature,reason FROM issued_ratings WHERE id=?')
    .get(id) as Pick<RatingDetail, 'status' | 'start' | 'signature' | 'reason'> | undefined
}
