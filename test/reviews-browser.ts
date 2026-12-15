import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { ReviewDetail, ReviewIndex } from '@receipts/contracts/rating-api'

export async function auditReviews(page: Page, origin: string): Promise<void> {
  const api = origin + '/api/ratings/reviews'
  const index: ReviewIndex = await (await page.request.get(api)).json()
  const day = index.days[0]
  const snapshot: ReviewDetail = await (await page.request.get(api + '/' + day)).json()
  const loss = snapshot.body.results.find(
    (row) =>
      row.agentBrier !== null && row.benchmarkBrier !== null && row.agentBrier > row.benchmarkBrier,
  )!
  await page.goto(origin + '/#/track-record')
  const archive = page.getByRole('link', { name: 'Daily reviews' })
  await archive.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('link', { name: day + ' UTC' }).click()
  await page.waitForURL(origin + '/#/reviews/' + day)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByText(snapshot.hash, { exact: true }).waitFor()
  await page.getByText(snapshot.signature!, { exact: true }).waitFor()
  const explorer = page.getByRole('link', { name: 'View publication on Solana Explorer' })
  assert.equal(await explorer.count(), 0)
  const filter = page.getByRole('button', { name: 'Losses to GT' })
  await filter.focus()
  await page.keyboard.press('Enter')
  const row = page
    .getByRole('listitem')
    .filter({ hasText: loss.receipt })
    .filter({ hasText: loss.horizon + 'h ·' })
  await row
    .getByText('BlinkTwice Brier ' + loss.agentBrier + ' · GT Brier ' + loss.benchmarkBrier)
    .waitFor()
  await row.getByText(loss.methodologyHash, { exact: true }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await row.getByRole('link', { name: 'Open receipt' }).click()
  const panel = page.locator('article[data-horizon="' + loss.horizon + '"]')
  await panel.waitFor()
  assert.ok(await panel.evaluate((el) => document.activeElement === el))
  assert.ok(page.url().includes('/ratings/' + loss.receipt + '?horizon=' + loss.horizon))
  await panel.locator('summary').click()
  for (const score of [loss.agentBrier, loss.benchmarkBrier])
    await panel.getByText(String(score), { exact: true }).first().waitFor()

  const url = origin + '/#/reviews/'
  await page.goto(url + '2026-02-30')
  await page.getByText('Invalid review date.').waitFor()
  await page.goto(url + '2000-01-01')
  await page.getByText('Daily review not found.').waitFor()

  const detailApi = api + '/' + day
  const base = snapshot.body.results[0]
  const fixture: ReviewDetail = {
    ...snapshot,
    mode: 'live',
    signature: null,
    body: {
      ...snapshot.body,
      mode: 'live',
      results: [
        { ...base, agentBrier: 0, benchmarkBrier: 0 },
        {
          ...base,
          receipt: 'pending-receipt',
          outcome: 'pending',
          agentBrier: null,
          benchmarkBrier: null,
        },
        {
          ...base,
          receipt: 'unresolved-receipt',
          outcome: 'unresolved',
          agentBrier: null,
          benchmarkBrier: null,
        },
      ],
    },
  }
  let unavailable = true
  await page.route(detailApi, (route) =>
    route.fulfill(
      unavailable ? { status: 503, json: { error: 'Unavailable' } } : { json: fixture },
    ),
  )
  await page.goto(url + day)
  await page.getByText('Could not load this review.').waitFor()
  unavailable = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByText('Awaiting publication').waitFor()
  await page.getByText('BlinkTwice Brier 0 · GT Brier 0').waitFor()
  assert.equal(await page.getByText('BlinkTwice Brier — · GT Brier —').count(), 2)
  assert.equal(await explorer.count(), 0)
  await filter.click()
  await page.getByText('No scored forecast lost to GT on this day.').waitFor()
  fixture.signature = 'example-signature'
  fixture.body.results = []
  await page.reload()
  await page.getByText('No horizons were due on this day.').waitFor()
  assert.equal(
    await explorer.getAttribute('href'),
    'https://explorer.solana.com/tx/example-signature',
  )
  await page.unroute(detailApi)
  await page.route(api, (route) => route.fulfill({ json: { mode: 'demo', days: [] } }))
  await page.getByRole('link', { name: 'All daily reviews' }).click()
  await page.getByText('No daily reviews recorded yet.').waitFor()
  await page.unroute(api)
  await page.setViewportSize({ width: 1280, height: 900 })
}
