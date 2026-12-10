import assert from 'node:assert/strict'
import test from 'node:test'
import { Ledger } from '@receipts/engine/ledger'
import type { Pool } from '@receipts/contracts/receipts'
import type { MarketSnapshot } from '@receipts/contracts/market-api'
import type { RatingSummary } from '@receipts/contracts/rating-api'
import { attachCommittedRatings } from '@receipts/engine/v2/market-ratings'
import { api } from './nitro-http'

function discoveredPool(pool: string, mint: string): Pool {
  return { pool, mint, name: pool, liquidity: 200, sources: ['new_pools'] }
}

function insertReceipt(
  ledger: Ledger,
  id: string,
  { pool, mint }: Pool,
  start: number | null,
  status: RatingSummary['status'] = 'open',
  signature: string | null = 'simulated',
): void {
  const { db } = ledger
  db.prepare('INSERT INTO eligibility_decisions VALUES (?, ?)').run(id, '{}')
  db.prepare('INSERT INTO analyst_ratings VALUES (?, ?, ?, ?)').run(
    id,
    id,
    pool,
    JSON.stringify({ rating: { grade: 'BBB' } }),
  )
  db.prepare(
    `INSERT INTO issued_ratings (id, rating, body, status, start, signature)
    VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, id, JSON.stringify({ pool, mint }), status, start, signature)
}

test('pool ratings select the latest eligible exact match across the ledger', (t) => {
  const ledger = new Ledger(':memory:')
  t.after(() => ledger.db.close())
  const target = discoveredPool('PoolA', 'MintA')
  const second = discoveredPool('PoolB', 'MintA')
  insertReceipt(ledger, 'older', target, 1)
  insertReceipt(ledger, 'a', target, 2, 'settled')
  insertReceipt(ledger, 'b', target, 2)
  insertReceipt(ledger, 'pending', target, 3, 'pending')
  insertReceipt(ledger, 'rejected', target, 4, 'rejected')
  insertReceipt(ledger, 'unsigned', target, 5, 'open', null)
  insertReceipt(ledger, 'undated', target, null)
  for (let n = 1; n <= 101; n++) insertReceipt(ledger, 'other-' + n, second, n)
  const pools = [second, discoveredPool('poolA', 'MintA'), target, discoveredPool('PoolA', 'mintA')]
  const matched = attachCommittedRatings(ledger.db, pools)
  assert.deepEqual(
    matched.map(({ rating }) => rating?.id ?? null),
    ['other-101', null, 'a', null],
  )
  assert.deepEqual(matched[2], {
    ...target,
    rating: { id: 'a', grade: 'BBB', status: 'settled', committedAt: 2 },
  })
  assert.deepEqual(attachCommittedRatings(ledger.db, []), [])
})

test('market API refreshes receipt links between reads of the same discovery snapshot', async (t) => {
  const ledger = new Ledger(':memory:')
  t.after(() => ledger.db.close())
  const pool = discoveredPool('PoolA', 'MintA')
  let discoveries = 0
  const routes = api(ledger, 'demo', {
    market: {
      async discoverFeeds() {
        discoveries++
        return {
          pools: [pool],
          feeds: [{ path: 'new_pools' }, { path: 'megafilter', issue: 'rate_limited' }],
        }
      },
    },
  })
  async function snapshot(): Promise<MarketSnapshot> {
    const response = await routes.request('/api/market/pools')
    assert.equal(response.status, 200)
    return response.json()
  }
  const before = await snapshot()
  assert.equal(before.ratingsMode, 'demo')
  assert.deepEqual(before.unavailableFeeds, ['megafilter'])
  assert.deepEqual(before.pools, [{ ...pool, rating: null }])
  insertReceipt(ledger, 'new', pool, 10)
  const after = await snapshot()
  assert.equal(discoveries, 1)
  assert.equal(after.fetchedAt, before.fetchedAt)
  assert.deepEqual(after.pools[0].rating, {
    id: 'new',
    grade: 'BBB',
    status: 'open',
    committedAt: 10,
  })
})
