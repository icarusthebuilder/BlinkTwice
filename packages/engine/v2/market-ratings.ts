import type { DatabaseSync } from 'node:sqlite'
import type { Pool } from '@receipts/contracts/receipts'
import type { CommittedPoolRating, MarketPool } from '@receipts/contracts/market-api'

export function attachCommittedRatings(db: DatabaseSync, pools: Pool[]): MarketPool[] {
  if (!pools.length) return []
  const matches = db
    .prepare(
      `
      WITH requested AS MATERIALIZED (
        SELECT key AS position, json_extract(value, '$[0]') AS pool,
          json_extract(value, '$[1]') AS mint FROM json_each(?)
      ), ranked AS (
        SELECT r.position, i.id, i.status, i.start AS committedAt,
          json_extract(a.body, '$.rating.grade') AS grade,
          row_number() OVER (PARTITION BY r.position ORDER BY i.start DESC, i.id ASC) AS rank
        FROM requested r JOIN issued_ratings i
          ON json_extract(i.body, '$.pool') = r.pool AND json_extract(i.body, '$.mint') = r.mint
        JOIN analyst_ratings a ON a.id = i.rating
        WHERE i.status IN ('open', 'settled') AND i.start IS NOT NULL AND i.signature IS NOT NULL
      )
      SELECT position, id, grade, status, committedAt FROM ranked WHERE rank = 1
    `,
    )
    .all(JSON.stringify(pools.map(({ pool, mint }) => [pool, mint]))) as unknown as Array<
    CommittedPoolRating & { position: number }
  >
  const ratings = new Map(matches.map(({ position, ...rating }) => [position, rating]))
  return pools.map((pool, index) => ({ ...pool, rating: ratings.get(index) ?? null }))
}
