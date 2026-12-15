import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { auditRatings } from './ratings-browser'
import { auditRatingsFeed } from './ratings-feed-browser'
import { auditMarketPools } from './market-browser'
import { auditForecastShare } from './forecast-share-browser'
import { auditActivity } from './activity-browser'
import { auditLedger } from './ledger-browser'
import { auditReviews } from './reviews-browser'
import { auditTrackRecord } from './track-record-browser'
import { auditRatingClaim } from './rating-claim-browser'
import { auditOrchid, auditScorecard } from './judge-walkthrough'

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
if (!executablePath) throw Error('Set CHROME_PATH to the Chrome executable')
const browser = await chromium.launch({ executablePath, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const origin = process.env.RECEIPTS_TEST_URL || 'http://127.0.0.1:4310'
  await auditMarketPools(page, origin)
  await auditRatings(page, origin)
  await auditRatingsFeed(page, origin)
  await auditForecastShare(page, origin)
  await auditActivity(page, origin)
  await auditReviews(page, origin)
  await auditTrackRecord(page, origin)
  const ledgerPage = await context.newPage()
  try {
    await auditLedger(ledgerPage, origin)
  } finally {
    await ledgerPage.close()
  }
  const claimPage = await browser.newPage()
  try {
    await auditRatingClaim(claimPage, origin)
  } finally {
    await claimPage.close()
  }
  await page.goto(origin + '/#/ledger')
  await page.getByText('Synthetic replay · simulated transactions').waitFor()
  mkdirSync('docs/images', { recursive: true })
  await page.getByRole('link', { name: 'Orchid / SOL' }).waitFor()
  await page.screenshot({ path: 'docs/images/ledger.png' })
  const search = page.getByRole('searchbox')
  await search.fill('Orchid')
  await page.waitForURL('**/ledger?q=Orchid')
  await page.getByRole('link', { name: 'Orchid / SOL' }).focus()
  await page.keyboard.press('Enter')
  await auditOrchid(page)
  await page.getByRole('button', { name: 'Verify digest' }).click()
  await page.getByText('Fixture digest matches.').waitFor()
  await page.getByRole('button', { name: 'Reveal outcomes' }).click()
  await page.getByText('24h · collapse').waitFor()
  await page.getByText(/Decisive closes at or below 0.3 USD/).waitFor()
  await page.getByText(/0 confirmed devnet transfers/).waitFor()
  await page.getByText('simulated transfer', { exact: true }).waitFor()
  await page.screenshot({ path: 'docs/images/receipt.png', fullPage: true })
  const orchidId = page.url().split('/').pop()!
  await page.goBack()
  await search.waitFor()
  assert.equal(await search.inputValue(), 'Orchid')
  await page.goto(origin + '/#receipt/' + orchidId)
  await page.getByRole('heading', { name: 'Orchid / SOL' }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Reveal outcomes' }).click()
  const entries = (await (await page.request.get(origin + '/api/ledger')).json()).entries as {
    id: string
    name: string
  }[]
  const next = entries.find((entry) => entry.id !== orchidId)!
  await page.goto(origin + '/#/receipts/' + next.id)
  await page.getByRole('heading', { name: next.name }).waitFor()
  await page.getByRole('button', { name: 'Reveal outcomes' }).waitFor()
  await page.goto(origin + '/#/receipts/missing')
  await page.getByText('Receipt not found.').waitFor()
  await page.goto(origin + '/#/unknown')
  await page.getByRole('heading', { name: 'Page not found' }).waitFor()
  await page.goto(origin + '/#scorecard')
  await page.getByRole('heading', { name: 'Methodology archive' }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await auditScorecard(page, origin)
  const toggle = page.getByRole('button', { name: 'Open navigation' })
  await toggle.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog')
  await drawer.waitFor()
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  assert.ok(await toggle.evaluate((el) => el === document.activeElement))
  await toggle.click()
  await drawer.getByRole('link', { name: 'Ledger', exact: true }).click()
  await page.getByRole('heading', { name: 'Forecast ledger' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await search.fill('no-such-token')
  await page.getByText('No matching receipts.').waitFor()
  await page.route('**/api/ledger', (r) =>
    r.fulfill({ status: 503, json: { error: 'Unavailable' } }),
  )
  await page.reload()
  await page.getByText('Could not load the ledger.').waitFor()
  await page.unroute('**/api/ledger')
  await page.getByRole('button', { name: 'Retry' }).click()
  await search.fill('')
  await page.getByRole('link', { name: 'Orchid / SOL' }).waitFor()
  const fakeId = 'claim-cancellation'
  await page.route('**/api/receipts/' + fakeId, async (route) => {
    const entry = await (await page.request.get(origin + '/api/receipts/' + orchidId)).json()
    entry.start = Math.floor(Date.now() / 1000)
    entry.receipt.mode = 'live'
    entry.receipt.reserve = 1000000
    await route.fulfill({ json: entry })
  })
  await page.exposeFunction('rejectWalletConnection', () => {
    throw new Error('Wallet request cancelled.')
  })
  await page.evaluate(() => {
    const injected = window as Window & { rejectWalletConnection?: () => Promise<never> }
    Object.assign(window, { solana: { connect: injected.rejectWalletConnection } })
  })
  await page.goto(origin + '/#/receipts/' + fakeId)
  await page.getByRole('button', { name: 'Sign claim' }).click()
  await page.getByText('Wallet request cancelled.').waitFor()
  assert.deepEqual(errors, [])
  console.info('Ledger, blind replay, verification, scorecard, and mobile layout passed.')
} finally {
  await browser.close()
}
