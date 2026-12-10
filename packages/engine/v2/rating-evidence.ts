import type { CoinGecko, MarketIssue } from '../market'
import { poolTrades, topTraders } from '../market-contracts'
import { describeIssue } from '../market'
import { candlePath } from '../candle-path'
import { digest, fieldAt, numberOf } from '../receipt-values'
import type { ScanInput } from './eligibility'

export const evidenceTools = [
  'get_token_info',
  'get_top_holders',
  'get_holders_chart',
  'get_top_traders',
  'get_pools',
  'get_pool_ohlcv',
  'get_pool_trades',
] as const
export type EvidenceTool = (typeof evidenceTools)[number]
export interface Measurement {
  field: string
  unit: string
  value: number
}
export interface RatingEvidence {
  id: string
  tool: EvidenceTool | 'eligibility'
  source: string
  at: number
  issue: string | null
  fields: Measurement[]
}

export function sealEvidence<T extends Omit<RatingEvidence, 'id'>>(body: T): T & { id: string } {
  return { ...body, id: digest(body) }
}

export function discoveryEvidence(input: ScanInput): RatingEvidence[] {
  return [
    sealEvidence({
      tool: 'eligibility',
      at: input.at,
      source: input.source,
      issue: null,
      fields: [
        { field: 'scan.pool_age', unit: 'hours', value: (input.at - input.created!) / 3600 },
        { field: 'scan.reserve_in_usd', unit: 'USD', value: input.reserve! },
      ],
    }),
    sealEvidence({
      tool: 'eligibility',
      at: input.at,
      source: input.infoSource,
      issue: null,
      fields: [{ field: 'scan.gt_score', unit: 'points', value: input.gtScore! }],
    }),
  ]
}

export function toolSources(
  input: Pick<ScanInput, 'mint' | 'pool'>,
  before: number,
): Record<EvidenceTool, string> {
  const token = '/onchain/networks/solana/tokens/' + input.mint
  const pool = '/onchain/networks/solana/pools/' + input.pool
  return {
    get_token_info: token + '/info',
    get_top_holders: token + '/top_holders?include_pnl_details=true',
    get_holders_chart: token + '/holders_chart?days=7',
    get_top_traders: token + '/top_traders?sort=realized_pnl_usd_desc',
    get_pools: pool,
    get_pool_ohlcv: candlePath(input.pool, before),
    get_pool_trades: pool + '/trades',
  }
}

function compactFields(tool: EvidenceTool, response: unknown, at: number): Measurement[] {
  const attributes = fieldAt(response, 'attributes')
  const fields: Measurement[] = []
  function add(field: string, unit: string, raw: unknown = fieldAt(attributes, field)): void {
    const value =
      unit === 'flag'
        ? ({ yes: 1, true: 1, '1': 1, no: 0, false: 0, '0': 0 } as Record<string, number>)[
            String(raw)
          ]
        : numberOf(raw)
    if (typeof value === 'number' && Number.isFinite(value)) fields.push({ field, unit, value })
  }
  switch (tool) {
    case 'get_token_info':
      add('holders.distribution_percentage.top_10', '%')
      add('developer_holding_percentage', '%')
      add('mint_authority', 'flag')
      add('freeze_authority', 'flag')
      add('holders.count', 'wallets')
      add('gt_score', 'points')
      break
    case 'get_top_holders':
      add('holders.0.unrealized_pnl_usd', 'USD')
      break
    case 'get_top_traders':
      topTraders.parse(attributes)
      add('traders.0.realized_pnl_usd', 'USD')
      break
    case 'get_pools':
      add('reserve_in_usd', 'USD')
      add('transactions.h1.sells', 'trades')
      add('transactions.h1.buys', 'trades')
      break
    case 'get_holders_chart': {
      const rows = fieldAt(attributes, 'token_holders_list')
      if (!Array.isArray(rows)) break
      const points = rows
        .filter(
          (row) =>
            Array.isArray(row) &&
            Number.isInteger(row[1]) &&
            row[1] >= 0 &&
            Date.parse(row[0]) <= at * 1000,
        )
        .sort((a, b) => Date.parse(a[0]) - Date.parse(b[0]))
      if (
        points.length > 1 &&
        points[0][1] > 0 &&
        Date.parse(points.at(-1)[0]) > Date.parse(points[0][0])
      )
        add('holder_count_change', '%', 100 * (points.at(-1)[1] / points[0][1] - 1))
      break
    }
    case 'get_pool_ohlcv': {
      const rows = fieldAt(attributes, 'ohlcv_list')
      if (!Array.isArray(rows)) break
      const lows = rows
        .filter(
          (row) =>
            Array.isArray(row) &&
            Number.isInteger(row[0]) &&
            row[0] + 300 <= at &&
            typeof row[3] === 'number' &&
            row[3] >= 0,
        )
        .map((row) => row[3])
      if (lows.length) add('minimum_complete_candle_low', 'USD', Math.min(...lows))
      break
    }
    case 'get_pool_trades': {
      const sells = poolTrades
        .parse(response)
        .filter(
          (row) =>
            fieldAt(row, 'attributes.kind') === 'sell' &&
            Date.parse(String(fieldAt(row, 'attributes.block_timestamp'))) <= at * 1000,
        )
      const volumes = sells
        .map((row) => numberOf(fieldAt(row, 'attributes.volume_in_usd')))
        .filter((value): value is number => value !== null && value >= 0)
      if (volumes.length) add('largest_sampled_sell', 'USD', Math.max(...volumes))
    }
  }
  return fields
}

export async function readRatingEvidence(
  tool: EvidenceTool,
  source: string,
  market: Pick<CoinGecko, 'get'>,
  clock: () => number,
): Promise<RatingEvidence & { issue: MarketIssue | 'no_measurements' | null }> {
  let issue: MarketIssue | 'no_measurements' | null = null
  let fields: Measurement[] = []
  let at: number
  try {
    const response = await market.get(source)
    at = clock()
    fields = compactFields(tool, response, at)
    if (!fields.length) issue = 'no_measurements'
  } catch (error) {
    at = clock()
    issue = describeIssue(error)
  }
  return sealEvidence({ tool, source, at, fields, issue })
}

export async function freezeEvidence(
  input: ScanInput,
  market: Pick<CoinGecko, 'get'>,
  clock: () => number,
): Promise<{ cutoff: number; evidence: RatingEvidence[] }> {
  const sources = toolSources(input, clock())
  const observations = await Promise.all(
    evidenceTools.map((tool) => readRatingEvidence(tool, sources[tool], market, clock)),
  )
  return { cutoff: clock(), evidence: [...discoveryEvidence(input), ...observations] }
}
