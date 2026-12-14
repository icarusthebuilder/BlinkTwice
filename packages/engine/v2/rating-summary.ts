import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import type { RatingSummary } from '@receipts/contracts/rating-api'
import type { Rating } from './rating-rules'

const summaryQuery = `SELECT i.id,i.status,i.start,i.signature,
  json_extract(i.body,'$.mint') AS mint,json_extract(i.body,'$.pool') AS pool,
  json_extract(a.body,'$.rating.grade') AS grade,json_extract(a.body,'$.rating.p6h') AS p6h,
  json_extract(a.body,'$.rating.p24h') AS p24h,json_extract(a.body,'$.rating.claims') AS claims,t.name,t.symbol,t.image_url
  FROM issued_ratings i JOIN analyst_ratings a ON a.id=i.rating LEFT JOIN token_metadata t ON t.mint=json_extract(i.body,'$.mint')`

function withReasons(row: Record<string, SQLOutputValue>): RatingSummary {
  const { claims, name, symbol, image_url, ...receipt } = row as unknown as Omit<
    RatingSummary,
    'reasons'
  > & {
    name: string | null
    symbol: string | null
    image_url: string | null
    claims: string
  }
  const citations: Rating['claims'] = JSON.parse(String(claims))
  const token =
    name || symbol || image_url
      ? { name: name ?? undefined, symbol: symbol ?? undefined, imageUrl: image_url ?? undefined }
      : undefined
  return { ...receipt, ...(token && { token }), reasons: citations.slice(0, 3) }
}

export function ratingSummary(db: DatabaseSync, id: string): RatingSummary {
  return withReasons(db.prepare(summaryQuery + ' WHERE i.id=?').get(id)!)
}

export function listRatingSummaries(db: DatabaseSync): RatingSummary[] {
  return db
    .prepare(summaryQuery + ' ORDER BY i.rowid DESC LIMIT 100')
    .all()
    .map(withReasons)
}
