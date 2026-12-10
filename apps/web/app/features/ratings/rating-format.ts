import type { Mode } from '@receipts/contracts/receipts'
import type { RatingSummary } from '../../api/ratings'
export function commitmentLabel(status: RatingSummary['status'], mode: Mode): string {
  if (status === 'pending') return 'Awaiting commitment'
  if (status === 'rejected') return 'Rejected'
  return mode === 'demo' ? 'Simulated commitment' : 'Committed'
}
export const usdc = (micros: number): string => (micros / 1_000_000).toFixed(6) + ' devnet USDC'
