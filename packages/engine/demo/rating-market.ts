import { discoveryPaths } from '../v2/eligibility'

export const demoStart = 1800000000
export const clockMarket = (
  clock: () => number,
  start = demoStart,
  mint = '1'.repeat(32),
  pool = '2'.repeat(32),
) => ({
  async get(path: string) {
    if (path === discoveryPaths[0])
      return [
        {
          attributes: {
            address: pool,
            pool_created_at: new Date((start - 3600) * 1000).toISOString(),
            reserve_in_usd: 10000,
            volume_usd: { h1: 5000 },
          },
          relationships: { base_token: { data: { id: 'solana_' + mint } } },
        },
      ]
    if (path.endsWith('/info')) return { attributes: { gt_score: 0 } }
    if (path.includes('/ohlcv/'))
      return {
        attributes: {
          ohlcv_list: [
            [
              Math.floor(
                Number(
                  new URL(path, 'http://fixture').searchParams.get('before_timestamp') ?? clock(),
                ) / 300,
              ) *
                300 -
                300,
              1,
              1,
              clock() > start ? 0.1 : 1,
              1,
              1,
            ],
          ],
        },
      }
    if (path.endsWith('/pools/' + pool))
      return { attributes: { address: pool, reserve_in_usd: 10000 } }
    return []
  },
})
