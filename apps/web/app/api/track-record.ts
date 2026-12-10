import type { Horizon } from '@receipts/contracts/receipts'
import type { TrackRecordResponse } from '@receipts/contracts/rating-api'
import { apiUrl, requestJson } from './http'

export function readTrackRecord(horizon: Horizon): Promise<TrackRecordResponse> {
  return requestJson(apiUrl('ratings/track-record') + '?horizon=' + horizon + 'h')
}
