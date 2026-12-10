import type { Mode } from '@receipts/contracts/receipts'
import type { HorizonScorecard } from '@receipts/contracts/scorecard'
import { apiUrl, requestJson } from './http'

export interface Scorecard {
  mode: Mode
  horizons: HorizonScorecard[]
}

export function readScorecard(version: string, signal: AbortSignal): Promise<Scorecard> {
  const query = version ? '?version=' + encodeURIComponent(version) : ''
  return requestJson(apiUrl('scorecard') + query, { signal })
}
