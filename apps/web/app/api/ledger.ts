import type { Mode, Receipt, Resolution } from '@receipts/contracts/receipts'
import { apiUrl, requestJson } from './http'
export interface ReceiptSummary {
  id: string
  name: string
  mint: string
  grade: string
  estimates: Receipt['estimates']
  start: number
  version: string
  results: Omit<Resolution, 'candles'>[]
}
export interface LedgerFeed {
  mode: Mode
  entries: ReceiptSummary[]
  skips: { mint: string; reason: string; at: number }[]
  publications: { id: string; body: Record<string, unknown>; signature: string | null }[]
}
export function readLedger(signal: AbortSignal): Promise<LedgerFeed> {
  return requestJson(apiUrl('ledger'), { signal })
}
