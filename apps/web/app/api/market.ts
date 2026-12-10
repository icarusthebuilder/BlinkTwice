import type { MarketSnapshot } from '@receipts/contracts/market-api'
import { apiUrl, requestJson } from './http'

export const readMarketPools = (): Promise<MarketSnapshot> => requestJson(apiUrl('market/pools'))
