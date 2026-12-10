import { candlePath } from './candle-path'
import { z } from 'zod'
import { numberOf } from './domain'
import {
  candleFields,
  discoveryRow,
  holdersChart,
  poolFields,
  tokenDetails,
  tokenInfo,
  topHolders,
  topTraders,
} from './market-contracts'
import type { Snapshot, Pool, Candle } from './domain'

const network = '/onchain/networks/solana'
const publicId = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const resource = z.object({ attributes: z.record(z.unknown()) })
export type MarketIssue = NonNullable<Snapshot['issue']>
class MarketError extends Error {
  constructor(readonly issue: MarketIssue) {
    super(issue)
  }
}
export function describeIssue(error: unknown): MarketIssue {
  if (error instanceof MarketError) return error.issue
  if (error instanceof z.ZodError || error instanceof SyntaxError) return 'malformed_response'
  return 'provider_unavailable'
}
export const now = (): number => Math.floor(Date.now() / 1000)
export class CoinGecko {
  constructor(
    private readonly key: string,
    private readonly request: typeof fetch = fetch,
  ) {}
  async get(path: string): Promise<unknown> {
    const response = await this.request('https://pro-api.coingecko.com/api/v3' + path, {
      headers: { 'x-cg-pro-api-key': this.key },
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    if ([401, 402, 403].includes(response.status)) throw new MarketError('access_denied')
    if (response.status === 429) throw new MarketError('rate_limited')
    if (response.status === 404) throw new MarketError('not_found')
    if (!response.ok) throw new MarketError('provider_unavailable')
    const envelope = z.record(z.unknown()).parse(await response.json())
    return envelope.data
  }
  async discover(): Promise<Pool[]> {
    const { pools, feeds } = await this.discoverFeeds()
    if (feeds.every((feed) => feed.issue)) throw Error('All discovery feeds unavailable')
    return pools
  }
  async discoverFeeds(): Promise<{
    pools: Pool[]
    feeds: { path: string; issue?: MarketIssue }[]
  }> {
    const paths = [
      network + '/new_pools',
      '/onchain/pools/megafilter?networks=solana&pool_created_hour_max=24&sort=pool_created_at_desc',
      network + '/dexes/pumpswap/pools',
    ]
    const pools = new Map<string, Pool>()
    const feeds: { path: string; issue?: MarketIssue }[] = []
    for (const path of paths) {
      let rows: unknown[]
      try {
        rows = z.array(z.unknown()).parse(await this.get(path))
      } catch (error) {
        feeds.push({ path, issue: describeIssue(error) })
        console.warn('Discovery feed unavailable:', path, describeIssue(error))
        continue
      }
      let validFeed = rows.length === 0
      for (const candidate of rows) {
        const parsed = discoveryRow.safeParse(candidate)
        if (!parsed.success) {
          console.warn('Malformed discovery row:', path)
          continue
        }
        const { attributes: a, relationships } = parsed.data
        validFeed = true
        const base = relationships.base_token.data.id
        const mint = base.replace(/^solana_/, '')
        const pool = String(a.address)
        const liquidity = numberOf(a.reserve_in_usd)
        const created = Date.parse(String(a.pool_created_at)) / 1000
        if (
          !base.startsWith('solana_') ||
          !publicId.test(mint) ||
          !publicId.test(pool) ||
          !Number.isFinite(created) ||
          created > now() ||
          now() - created > 86400 ||
          liquidity === null ||
          liquidity <= 0
        )
          continue
        const prior = pools.get(mint)
        const sources = [...new Set([...(prior?.sources ?? []), path])]
        if (prior && prior.liquidity >= liquidity) prior.sources = sources
        else pools.set(mint, { mint, pool, name: String(a.name).slice(0, 100), liquidity, sources })
      }
      feeds.push({ path, issue: validFeed ? undefined : 'malformed_response' })
    }
    return { feeds, pools: [...pools.values()].sort((a, b) => b.liquidity - a.liquidity) }
  }
  private async snapshot(path: string, contract: z.ZodTypeAny): Promise<Snapshot> {
    const attributes = resource.parse(await this.get(path)).attributes
    contract.parse(attributes)
    return { path, at: now(), fields: attributes, available: true }
  }
  async evidence(candidate: Pool): Promise<Snapshot[]> {
    const token = network + '/tokens/' + candidate.mint
    const endpoints = [
      [network + '/pools/' + candidate.pool, poolFields],
      [token + '/info', tokenInfo],
      [token + '/top_holders?include_pnl_details=true', topHolders],
      [token + '/holders_chart?days=7', holdersChart],
      [token + '/top_traders', topTraders],
      [token, tokenDetails],
    ] as const
    return Promise.all(
      endpoints.map(async ([path, contract]) => {
        try {
          return await this.snapshot(path, contract)
        } catch (error) {
          const issue = describeIssue(error)
          console.warn('CoinGecko evidence unavailable:', path, issue)
          return { path, at: now(), fields: {}, available: false, issue }
        }
      }),
    )
  }
  async candles(pool: string, end: number): Promise<{ source: string; candles: Candle[] }> {
    const source = candlePath(pool, end)
    const attributes = resource.parse(await this.get(source)).attributes
    const rows = candleFields.parse(attributes).ohlcv_list
    return { source, candles: rows.map((c) => [c[0], c[4]] as Candle).sort((a, b) => a[0] - b[0]) }
  }
}
