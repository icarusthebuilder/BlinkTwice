import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { MarketSnapshot } from '@receipts/contracts/market-api'
import type { RatingList, RatingDetail } from '@receipts/contracts/rating-api'

export async function auditMarketPools(page: Page, origin: string): Promise<void> {
  const marketPath = '**/api/market/pools'
  let releaseRequest!: () => void
  const holdRequest = new Promise<void>((resolve) => {
    releaseRequest = resolve
  })
  await page.route(marketPath, async (route) => {
    await holdRequest
    await route.fulfill({ status: 503, json: {} })
  })
  await page.goto(origin + '/#/market')
  await page.getByText(/Fetching pools from CoinGecko/).waitFor()
  releaseRequest()
  await page.getByText(/Live pools unavailable/).waitFor()
  await page.unroute(marketPath)
  const snapshot: MarketSnapshot = {
    fetchedAt: 1700000000,
    unavailableFeeds: [],
    pools: [],
    ratingsMode: 'demo',
  }
  await page.route(marketPath, (route) => route.fulfill({ json: snapshot }))
  await page.getByRole('button', { name: 'Retry' }).focus()
  await page.keyboard.press('Enter')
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
  snapshot.unavailableFeeds = ['fixture']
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
    {
      ...pool,
      pool: 'second-pool',
      name: 'New pool ' + 'Z'.repeat(90),
      liquidity: 42,
      rating: null,
    },
  ]
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(origin + '/#/market')
    await page.reload()
    assert.equal(
      await page
        .locator('.layout-wrapper')
        .evaluate((shell) => getComputedStyle(shell).backgroundColor),
      'rgb(243, 244, 242)',
    )
    await page.getByRole('columnheader', { name: /24-hour risk forecast.*Simulated ratings/s }).waitFor()
    await page.getByText(/1 discovery feed unavailable/).waitFor()
    const rated = page.getByRole('row').filter({ hasText: 'Rated pool' })
    const unrated = page.getByRole('row').filter({ hasText: 'New pool' })
    assert.equal(
      await rated.getByRole('link', { name: 'Rated pool' }).getAttribute('href'),
      'https://www.geckoterminal.com/solana/pools/' + settled.pool,
    )
    await rated.getByText(detail.analyst.rating.grade, { exact: true }).waitFor()
    await rated
      .getByText(/Settled/)
      .last()
      .waitFor()
    await unrated.getByText('No committed rating').waitFor()
    assert.equal(await unrated.getByRole('link', { name: 'View receipt' }).count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await rated.getByRole('link', { name: 'Rated pool' }).focus()
    await page.keyboard.press('Tab')
    assert.ok(
      await rated
        .getByRole('link', { name: 'View receipt' })
        .evaluate((link) => link === document.activeElement && link.matches(':focus-visible')),
    )
    await page.keyboard.press('Enter')
    await page.waitForURL('**/ratings/' + settled.id)
    await page.getByText('Receipt hash and transaction', { exact: true }).click()
    await page.getByText(settled.mint, { exact: true }).waitFor()
    await page.getByText(settled.pool, { exact: true }).waitFor()
    await page.goBack()
    await page.waitForURL('**/#/market')
    await rated.waitFor()
  }
  await page.unroute(marketPath)
}
