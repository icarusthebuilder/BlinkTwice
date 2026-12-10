import type { TrackRecordResponse } from '@receipts/contracts/rating-api'
import { readTrackRecord } from '@receipts/engine/v2/track-record'
import { getRequestURL } from 'h3'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts
  const db = ledger.db

  const horizon = getRequestURL(event).searchParams.get('horizon') ?? '24h'
  if (horizon !== '6h' && horizon !== '24h') return json({ error: 'INVALID_HORIZON' }, 400)
  return json({
    mode,
    ...readTrackRecord(db, horizon === '6h' ? 6 : 24),
  } satisfies TrackRecordResponse)
})
