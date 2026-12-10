import { now } from '@receipts/engine/market'
import { attachCommittedRatings } from '@receipts/engine/v2/market-ratings'
import type { MarketDiscovery, MarketSnapshot } from '@receipts/contracts/market-api'
import { apiHandler, json } from '../../../http'
let snapshot: Promise<MarketDiscovery> | undefined
let refreshAt = 0

export default apiHandler(async (event) => {
  const { market, ledger, mode } = event.context.receipts

  if (!market) return json({ error: 'CoinGecko API key is not configured.' }, 503)
  if (!snapshot || now() >= refreshAt) {
    refreshAt = now() + 600
    snapshot = market
      .discoverFeeds()
      .then(({ pools, feeds }) => {
        const unavailableFeeds = feeds.filter((feed) => feed.issue).map((feed) => feed.path)
        if (unavailableFeeds.length === feeds.length) throw Error('Discovery unavailable')
        return { fetchedAt: now(), pools, unavailableFeeds }
      })
      .catch((error: unknown) => {
        refreshAt = now() + 30
        throw error
      })
  }
  let discovery: MarketDiscovery
  try {
    discovery = await snapshot
  } catch {
    return json({ error: 'CoinGecko discovery is unavailable. Retry in 30 seconds.' }, 503)
  }
  return json({
    ...discovery,
    ratingsMode: mode,
    pools: attachCommittedRatings(ledger.db, discovery.pools),
  } satisfies MarketSnapshot)
})
