import type { Mode, Pool } from './receipts'
import type { Rating } from './rating-model'

export interface MarketDiscovery {
  fetchedAt: number
  pools: Pool[]
  unavailableFeeds: string[]
}

export interface CommittedPoolRating {
  id: string
  grade: Rating['grade']
  status: 'open' | 'settled'
  committedAt: number
}

export interface MarketPool extends Pool {
  rating: CommittedPoolRating | null
}

export interface MarketSnapshot extends MarketDiscovery {
  ratingsMode: Mode
  pools: MarketPool[]
}
