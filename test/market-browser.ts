import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { MarketSnapshot } from '@receipts/contracts/market-api'
import type { RatingList, RatingDetail } from '@receipts/contracts/rating-api'

export async function auditMarketPools(page: Page, origin: string): Promise<void> {
  const marketPath = '**/api/market/pools'
  await page.route(marketPath, (route) => route.fulfill({ status: 503, json: {} }))
  await page.goto(origin + '/#/market')
  await page.getByText(/Live pools unavailable/).waitFor()
  await page.unroute(marketPath)
  const snapshot: MarketSnapshot = {
    fetchedAt: 1700000000,
    unavailableFeeds: [],
    pools: [],
    ratingsMode: 'demo',
  }
  await page.route(marketPath, (route) => route.fulfill({ json: snapshot }))
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByText('No qualifying pools in the available feeds.').waitFor()

  const list: RatingList = await (await page.request.get(origin + '/api/ratings')).json()
  const settled = list.items.find((receipt) => receipt.status === 'settled')
  assert.ok(settled)
  const detail: RatingDetail = await (
    await page.request.get(origin + '/api/ratings/' + settled.id)
  ).json()
  assert.ok(detail.start !== null && detail.status === 'settled')
  const pool = {
    name: 'Rated pool',
    liquidity: 123,
    mint: settled.mint,
    pool: settled.pool,
    sources: [],
  }
  snapshot.pools = [
    {
      ...pool,
      rating: {
        id: detail.id,
        grade: detail.analyst.rating.grade,
        status: detail.status,
        committedAt: detail.start,
      },
    },
    { ...pool, pool: 'second-pool', name: 'New pool', rating: null },
  ]
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(origin + '/#/market')
    await page.reload()
    await page.getByRole('columnheader', { name: /BlinkTwice rating.*Simulated ratings/s }).waitFor()
    const rated = page.getByRole('row').filter({ hasText: 'Rated pool' })
    const unrated = page.getByRole('row').filter({ hasText: 'New pool' })
    assert.equal(
      await rated.getByRole('link', { name: 'Rated pool' }).getAttribute('href'),
      'https://www.geckoterminal.com/solana/pools/' + settled.pool,
    )
    await rated.getByText(detail.analyst.rating.grade, { exact: true }).waitFor()
    await rated.getByText('Settled', { exact: true }).waitFor()
    await unrated.getByText('No committed rating').waitFor()
    assert.equal(await unrated.getByRole('link', { name: 'View receipt' }).count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await rated.getByRole('link', { name: 'View receipt' }).click()
    await page.waitForURL('**/ratings/' + settled.id)
    const addresses = page.getByRole('paragraph').filter({ hasText: 'Method ' }).locator('code')
    await addresses.first().waitFor()
    assert.deepEqual(await addresses.allTextContents(), [settled.mint, settled.pool])
  }
  await page.unroute(marketPath)
}
