import type { Fact, Horizon, Snapshot } from './domain'
import { fieldAt, numberOf } from './receipt-values'

export function extractFacts(evidence: Snapshot[]): Fact[] {
  const read = (source: string, field: string, label: string, unit: string): Fact => {
    const raw = fieldAt(evidence.find((s) => s.path.includes(source))?.fields, field)
    const flag = String(raw).trim().toLowerCase()
    const value =
      unit !== 'flag'
        ? numberOf(raw)
        : ['yes', 'true', '1'].includes(flag)
          ? 1
          : ['no', 'false', '0'].includes(flag)
            ? 0
            : null
    return {
      source: evidence.find((s) => s.path.includes(source))?.path ?? source,
      field,
      label,
      unit,
      value,
    }
  }
  return [
    read('/pools/', 'reserve_in_usd', 'Pool liquidity', 'USD'),
    read('/info', 'holders.distribution_percentage.top_10', 'Top ten holders', '%'),
    read('/info', 'developer_holding_percentage', 'Developer holdings', '%'),
    read('/pools/', 'transactions.h1.buys', 'Hourly buys', 'trades'),
    read('/pools/', 'transactions.h1.sells', 'Hourly sells', 'trades'),
    read('/info', 'mint_authority', 'Mint authority active', 'flag'),
    read('/info', 'freeze_authority', 'Freeze authority active', 'flag'),
    read('/info', 'gt_score', 'GT Score', 'points'),
    read('/top_holders', 'holders.0.unrealized_pnl_usd', 'Largest holder unrealized PnL', 'USD'),
    read('/top_traders', 'traders.0.realized_pnl_usd', 'Leading trader realized PnL', 'USD'),
    read('/info', 'holders.count', 'Current holders', 'wallets'),
    read('/holders_chart', 'token_holders_list.0.1', 'First holder count in chart', 'wallets'),
    ...(evidence.some((s) => s.path.startsWith('alpha-inspector/'))
      ? [
          read(
            'alpha-inspector/',
            'fraud_probability',
            'AlphaInspector 24h liquidity-drain estimate',
            'probability',
          ),
        ]
      : []),
  ]
}
function riskFactors(facts: Fact[]): (number | null)[] {
  const [liquidity, holders, dev, buys, sells, mint, freeze] = facts.map((f) => f.value)
  return [
    liquidity === null ? null : 1 - Math.min(liquidity / 100000, 1),
    holders === null ? null : holders / 100,
    dev === null ? null : dev / 20,
    buys !== null && sells !== null && buys + sells > 0 ? sells / (buys + sells) : null,
    mint,
    freeze,
  ]
}
export function forecast(facts: Fact[]): Record<Horizon, number> {
  const known = riskFactors(facts).filter((n): n is number => n !== null)
  if (known.length < 2) throw Error('Insufficient observed risk factors')
  const average = known.reduce((sum, v) => sum + Math.min(1, Math.max(0, v)), 0) / known.length
  const p24 = Math.round((0.08 + average * 0.84) * 1000) / 1000
  return { 6: Math.round(p24 * 620) / 1000, 24: p24 }
}
