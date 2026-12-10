import type { Entry } from '@receipts/contracts/receipts'
import type { SettlementSummary } from '@receipts/contracts/scorecard'
import { apiUrl, requestJson } from './http'
import type { SignedClaim } from '../wallet/signClaim'

export type ReceiptDetail = Entry & { settlement: SettlementSummary }
export function receiptUrl(id: string): string {
  return apiUrl('receipts/' + encodeURIComponent(id))
}
export function readReceipt(id: string, signal: AbortSignal): Promise<ReceiptDetail> {
  return requestJson(receiptUrl(id), { signal })
}
export function verifyReceipt(
  id: string,
  signal: AbortSignal,
): Promise<{ content: boolean; onchain: boolean | null }> {
  return requestJson(receiptUrl(id) + '/verify', { signal })
}
export function registerClaim(id: string, claim: SignedClaim): Promise<{ claimed: true }> {
  return requestJson(receiptUrl(id) + '/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claim),
  })
}
