import type { RatingSummary } from '../../api/ratings'
import type { Mode } from '@receipts/contracts/receipts'

const demoTokens: Record<string, NonNullable<RatingSummary['token']>> = {
  ['1'.repeat(32)]: { name: 'Solstice', symbol: 'SOLS', imageUrl: '/brand/demo-solstice.svg' },
  ['3'.repeat(32)]: { name: 'Tidal', symbol: 'TIDE', imageUrl: '/brand/demo-tidal.svg' },
}

export function ratingIdentity(
  mint: string,
  mode: Mode,
  metadata?: RatingSummary['token'],
): { name: string; symbol?: string; initials: string; imageUrl?: string } {
  const token = metadata ?? (mode === 'demo' ? demoTokens[mint] : undefined)
  const shortMint = mint.length > 16 ? mint.slice(0, 7) + '…' + mint.slice(-6) : mint
  return {
    name: token?.name || token?.symbol || shortMint,
    symbol: token?.name ? token.symbol : undefined,
    initials: (token?.symbol || token?.name || mint).slice(0, 2).toUpperCase(),
    imageUrl: token?.imageUrl,
  }
}
