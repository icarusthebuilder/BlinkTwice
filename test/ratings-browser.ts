import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import { evidenceCopy } from '../apps/web/app/features/ratings/evidence-copy'
import { date } from '../apps/web/app/theme/format'
import type { RatingList } from '@receipts/contracts/rating-api'
import type { RatingDetail } from '../apps/web/app/api/ratings'

export async function auditRatings(page: Page, origin: string): Promise<void> {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const requests: string[] = []
    const recordRequest = (request: import('playwright-core').Request): void => {
      if (request.url().startsWith(origin + '/api/')) requests.push(request.url())
    }
    page.on('request', recordRequest)
    await page.goto(origin)
    await page.waitForURL('**/#/ratings')
    const settled = page.getByRole('article').filter({ hasText: 'Settled rating' })
    await settled.waitFor()
    page.off('request', recordRequest)
    assert.deepEqual([...new Set(requests)].sort(), [origin + '/api/feed', origin + '/api/ratings'])
    assert.equal(await settled.getByRole('link', { name: 'View mainnet commitment' }).count(), 0)
    await settled.getByText('Token address', { exact: true }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const reason = settled.getByRole('listitem').getByRole('link').last()
    const reasonText = await reason.innerText()
    await reason.focus()
    await page.keyboard.press('Enter')
    const verifyFocus = async (view: Page): Promise<void> => {
      const citation = view.locator('li[data-citation]:focus')
      await citation.waitFor()
      await citation.getByText(reasonText, { exact: true }).waitFor()
      const receipt: RatingDetail = await (
        await view.request.get(
          origin + '/api/ratings/' + new URL(view.url()).hash.split('/').pop()!.split('?')[0],
        )
      ).json()
      const index = Number(await citation.getAttribute('data-citation')) - 1
      const claim = receipt.analyst.rating.claims[index]
      const observation = receipt.analyst.evidence.find((source) => source.id === claim.evidenceId)!
      await citation.getByText(observation.source, { exact: true }).waitFor()
      await citation.getByText(date(observation.at), { exact: false }).waitFor()
    }
    await verifyFocus(page)
    const tab = await page.context().newPage()
    try {
      await tab.goto(page.url())
      await verifyFocus(tab)
    } finally {
      await tab.close()
    }
    await page.getByRole('link', { name: 'All ratings' }).click()
    await page.getByRole('link', { name: 'Compare all committed ratings' }).click()
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 24h' }).waitFor()
    await page.getByText('0.128226 devnet USDC', { exact: true }).waitFor()
    await page.getByRole('button', { name: '6h' }).click()
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 6h' }).waitFor()
    await page.getByText('0.392547 devnet USDC', { exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('link', { name: /^Inspect receipt / }).click()
    await page.getByRole('heading', { name: 'Forecast evidence' }).waitFor()
    const id = page.url().split('/').pop()
    const detail: RatingDetail = await (
      await page.request.get(origin + '/api/ratings/' + id)
    ).json()
    for (const claim of detail.analyst.rating.claims) {
      const source = detail.analyst.evidence.find((e) => e.id === claim.evidenceId)
      assert.ok(source)
      await page
        .getByRole('listitem')
        .filter({ hasText: evidenceCopy(claim) })
        .getByText(source.source, { exact: true })
        .waitFor()
    }
    await page.getByRole('button', { name: 'Verify commitment' }).click()
    await page.getByText('Simulated memo verified locally.').waitFor()
    await page.getByText('Simulated rating. Claims are read-only in this demo.').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Sign claim' }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'View devnet transfer' }).count(), 0)
    for (const horizon of detail.horizons) {
      const panel = page.locator('article[data-horizon="' + horizon.horizon + '"]')
      await panel.getByRole('heading', { name: 'Collapse detected' }).waitFor()
      await panel.locator('summary').click()
      await panel.getByText(String(horizon.settlement!.score.agentBrier), { exact: true }).waitFor()
      await panel
        .getByText(String(horizon.settlement!.score.benchmarkBrier), { exact: true })
        .waitFor()
      const payment = detail.payments.find((p) => p.horizon === horizon.horizon)!
      await panel
        .locator('.transfer')
        .filter({ hasText: payment.wallet })
        .getByText((payment.amountMicros / 1e6).toFixed(6) + ' test USDC')
        .waitFor()
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const detailPath = '**/api/ratings/' + id
    await page.route(detailPath, (route) => route.fulfill({ json: { ...detail, mode: 'live' } }))
    await page.reload()
    const transfers = page.getByRole('link', { name: 'View devnet transfer' })
    await page.locator('[data-horizon] summary').first().waitFor()
    for (const toggle of await page.locator('[data-horizon] summary').all()) await toggle.click()
    await transfers.first().waitFor()
    assert.deepEqual(
      await transfers.evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
      detail.payments
        .filter((p) => p.signature)
        .map(
          (p) =>
            'https://explorer.solana.com/tx/' +
            encodeURIComponent(p.signature!) +
            '?cluster=devnet',
        ),
    )
    await page.unroute(detailPath)
    await page.getByRole('link', { name: 'All ratings' }).click()
    await page
      .getByRole('article')
      .filter({ hasText: 'Active rating' })
      .locator('.token-link')
      .click()
    await page.getByText(/Coverage incomplete/).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Insufficient data' }).waitFor()
    await page.getByRole('heading', { name: 'Awaiting result' }).waitFor()
  }
  const ratings: RatingList = await (await page.request.get(origin + '/api/ratings')).json()
  const [summary] = ratings.items
  await auditDetailFallbacks(page, origin, summary.id)
  await page.route('**/api/ratings', (route) =>
    route.fulfill({
      json: {
        mode: 'live',
        items: [{ ...summary, reasons: [] }],
      },
    }),
  )
  await page.goto(origin)
  await page.getByText('24-hour risk grade', { exact: true }).waitFor()
  await page.getByText(/Live forecasts/).waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'View mainnet commitment' }).getAttribute('href'),
    'https://explorer.solana.com/tx/' + encodeURIComponent(summary.signature!),
  )
  assert.equal(await page.locator('.rating-reasons').count(), 0)
  await page.unroute('**/api/ratings')
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function auditDetailFallbacks(page: Page, origin: string, id: string): Promise<void> {
  const path = '/api/ratings/' + id
  const detail: RatingDetail = await (await page.request.get(origin + path)).json()
  const mint = 'X'.repeat(68)
  const pool = 'Y'.repeat(128)
  const fixture: RatingDetail = {
    ...detail,
    mode: 'live',
    status: 'rejected',
    token: undefined,
    receipt: { ...detail.receipt, mint, pool },
    analyst: { ...detail.analyst, rating: { ...detail.analyst.rating, claims: [] } },
  }
  let status = 503
  let releaseRequest: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    releaseRequest = resolve
  })
  const pattern = '**' + path
  await page.route(pattern, async (route) => {
    await gate
    await route.fulfill({ status, json: status === 200 ? fixture : { error: 'Unavailable' } })
  })
  try {
    await page.goto('about:blank')
    await page.goto(origin + '/#/ratings/' + id)
    await page.getByText(/Loading rating/).waitFor()
    releaseRequest()
    await page.getByText('Could not load rating.').waitFor()
    status = 200
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByRole('heading', { name: 'XXXXXXX\u2026XXXXXX' }).waitFor()
    await page.getByRole('button', { name: 'Inspect evidence' }).focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Forecast evidence')
    await page.getByText('No cited observations are available for this forecast.').waitFor()
    await page.getByText('Receipt hash and transaction').focus()
    await page.keyboard.press('Enter')
    await page.getByText(pool, { exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    fixture.token = {
      name: 'Fixture token',
      symbol: 'FIX',
      imageUrl: '/missing-fixture-avatar.png',
    }
    await page.reload()
    await page.getByRole('heading', { name: 'Fixture token' }).waitFor()
    await page.locator('.token-avatar').getByText('FI', { exact: true }).waitFor()
  } finally {
    releaseRequest()
    await page.unroute(pattern)
  }
}
