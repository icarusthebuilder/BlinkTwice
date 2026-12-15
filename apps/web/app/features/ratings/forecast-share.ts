import type { LocationQuery, LocationQueryRaw } from 'vue-router'
import type { RatingDetail } from '../../api/ratings'
import { percent } from '../../theme/format'

export function shareQuery(query: LocationQuery, citationCount: number): LocationQueryRaw {
  const { horizon, citation } = query
  if (horizon === '6' || horizon === '24') return { horizon }
  if (
    typeof citation === 'string' &&
    /^[1-9]\d*$/.test(citation) &&
    Number(citation) <= citationCount
  )
    return { citation }
  return {}
}

export function forecastText(detail: RatingDetail, url: string): string {
  const { grade, p6h, p24h } = detail.analyst.rating
  return [
    `BlinkTwice · ${detail.mode === 'demo' ? 'Demo' : 'Live'} · Mint ${detail.receipt.mint}`,
    `Grade ${grade} · Collapse forecast: 6h ${percent(p6h)} / 24h ${percent(p24h)}`,
    url,
  ].join('\n')
}
