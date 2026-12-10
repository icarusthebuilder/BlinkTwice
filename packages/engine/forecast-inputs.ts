import type { Fact, Mode, Pool, Snapshot } from './domain'
import { fieldAt, numberOf } from './receipt-values'

type ObservationId =
  | 'liquidity'
  | 'concentration'
  | 'developer'
  | 'buys'
  | 'sells'
  | 'mint'
  | 'freeze'
  | 'benchmark'
  | 'holderPnl'
  | 'traderPnl'
  | 'holderCount'
  | 'firstCount'
type Observations = Record<ObservationId, Fact> & { drain?: Fact }

export function observeForecastInputs(
  pool: Pick<Pool, 'pool' | 'mint'>,
  evidence: Snapshot[],
  mode: Mode,
): Observations {
  const root = mode === 'demo' ? '/fixture' : '/onchain/networks/solana'
  const poolPath = root + '/pools/' + pool.pool
  const token = root + '/tokens/' + pool.mint
  const info = token + '/info'
  const alpha = 'alpha-inspector/inspect/' + pool.mint
  function read(source: string, field: string, label: string, unit: string): Fact {
    const matches = evidence.filter((snapshot) => snapshot.path === source)
    if (matches.length > 1) throw Error('Ambiguous evidence snapshot')
    const raw = matches[0]?.available ? fieldAt(matches[0].fields, field) : undefined
    const flag = String(raw).trim().toLowerCase()
    const value =
      unit !== 'flag'
        ? numberOf(raw)
        : ['yes', 'true', '1'].includes(flag)
          ? 1
          : ['no', 'false', '0'].includes(flag)
            ? 0
            : null
    return { source, field, label, unit, value }
  }
  return {
    liquidity: read(poolPath, 'reserve_in_usd', 'Pool liquidity', 'USD'),
    concentration: read(info, 'holders.distribution_percentage.top_10', 'Top ten holders', '%'),
    developer: read(info, 'developer_holding_percentage', 'Developer holdings', '%'),
    buys: read(poolPath, 'transactions.h1.buys', 'Hourly buys', 'trades'),
    sells: read(poolPath, 'transactions.h1.sells', 'Hourly sells', 'trades'),
    mint: read(info, 'mint_authority', 'Mint authority active', 'flag'),
    freeze: read(info, 'freeze_authority', 'Freeze authority active', 'flag'),
    benchmark: read(info, 'gt_score', 'GT Score', 'points'),
    holderPnl: read(
      token + '/top_holders?include_pnl_details=true',
      'holders.0.unrealized_pnl_usd',
      'Largest holder unrealized PnL',
      'USD',
    ),
    traderPnl: read(
      token + '/top_traders',
      'traders.0.realized_pnl_usd',
      'Leading trader realized PnL',
      'USD',
    ),
    holderCount: read(info, 'holders.count', 'Current holders', 'wallets'),
    firstCount: read(
      token + '/holders_chart?days=7',
      'token_holders_list.0.1',
      'First holder count in chart',
      'wallets',
    ),
    ...(evidence.some((s) => s.path === alpha)
      ? {
          drain: read(
            alpha,
            'fraud_probability',
            'AlphaInspector 24h liquidity-drain estimate',
            'probability',
          ),
        }
      : {}),
  }
}
