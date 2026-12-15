import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { LedgerFeed } from '../apps/web/app/api/ledger'

async function checkLayouts(page: Page, scenario: string): Promise<void> {
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.evaluate(() => document.fonts.ready)
    const row = page.locator('.receipt-row').first()
    const identity = await row.locator('.identity').boundingBox()
    const grade = await row.getByText('Grade', { exact: true }).boundingBox()
    const issued = await row.locator('time').boundingBox()
    assert.ok(identity && grade && issued)
    assert.equal(
      await page
        .locator('.layout-wrapper')
        .evaluate((shell) => getComputedStyle(shell).backgroundColor),
      'rgb(243, 244, 242)',
    )
    if (width === 390) assert.ok(identity.y < grade.y && grade.y < issued.y)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.CAPTURE_LEDGER === '1') {
      await page.screenshot({
        path: 'docs/design/redesign/ledger/after-' + width + '-' + scenario + '.png',
        fullPage: true,
      })
    }
  }
}

export async function auditLedger(page: Page, origin: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(origin)
  await page.getByRole('link', { name: 'Ledger', exact: true }).press('Enter')
  const search = page.getByRole('searchbox')
  const orchid = page.getByRole('link', { name: 'Orchid / SOL' })
  await orchid.waitFor()
  await checkLayouts(page, 'demo')
  await search.fill('Orchid')
  await page.waitForURL('**/ledger?q=Orchid')
  await search.press('Tab')
  assert.ok(await orchid.evaluate((link) => link === document.activeElement))
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Orchid / SOL' }).waitFor()
  await page.goBack()
  await orchid.waitFor()
  assert.equal(await search.inputValue(), 'Orchid')
  const feed: LedgerFeed = await (await page.request.get(origin + '/api/ledger')).json()
  const mint = 'LedgerFixture' + 'X'.repeat(44)
  const entry = { ...feed.entries[0], id: 'f'.repeat(100), name: 'Fixture' + 'A'.repeat(65), mint }
  const fixture: LedgerFeed = {
    ...feed,
    entries: [entry],
    skips: [{ mint, reason: 'Fixture: insufficient observations', at: entry.start }],
  }
  await page.route('**/api/ledger', (route) => route.fulfill({ json: fixture }))
  try {
    await page.goto(origin + '/#ledger?source=bookmark&q=LedgerFixture')
    await page.reload()
    const receipt = page.getByRole('link', { name: entry.name })
    await receipt.waitFor()
    assert.equal(await receipt.getAttribute('href'), '#/receipts/' + entry.id)
    await page.locator('.skipped summary').press('Enter')
    await page.getByText(fixture.skips[0].reason).waitFor()
    await checkLayouts(page, 'long-id-fixture')
    await search.fill('missing')
    await page.getByText('No matching receipts.').waitFor()
    assert.match(page.url(), /source=bookmark/)
    fixture.entries = []
    await page.reload()
    await page.getByText('Waiting for the first confirmed forecast.').waitFor()
  } finally {
    await page.unroute('**/api/ledger')
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}
