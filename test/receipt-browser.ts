import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import type { Entry } from '@receipts/contracts/receipts'
import { chromium, type Page } from 'playwright-core'
import type { ReceiptDetail } from '../apps/web/app/api/receipts'

const origin = process.env.RECEIPTS_TEST_URL ?? 'http://127.0.0.1:3000'
async function capture(page: Page, state: string): Promise<void> {
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.evaluate(() => document.fonts.ready)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      state + ': ' + width,
    )
    if (process.env.CAPTURE_RECEIPT === '1') {
      await page.screenshot({
        path: 'docs/design/redesign/receipt/after-' + width + '-' + state + '.png',
        fullPage: true,
      })
    }
  }
}

async function auditDemo(page: Page): Promise<ReceiptDetail> {
  await page.goto(origin)
  await page.getByRole('link', { name: 'Ledger', exact: true }).click()
  await page.getByRole('searchbox').fill('Orchid')
  await page.waitForURL('**/ledger?q=Orchid')
  await page.getByRole('link', { name: 'Orchid / SOL' }).press('Enter')
  await page.getByRole('heading', { name: 'Orchid / SOL' }).waitFor()
  const id = page.url().split('/').pop()!
  const entry: ReceiptDetail = await (await page.request.get(origin + '/api/receipts/' + id)).json()
  const reveal = page.getByRole('button', { name: 'Reveal outcomes' })
  assert.equal(await reveal.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.getByRole('heading', { name: 'Settlement' }).count(), 0)
  assert.equal(await page.locator('canvas').count(), 0)
  await capture(page, 'demo')
  const freeze = page.getByText('Freeze authority · Inactive', { exact: true })
  await freeze.press('Enter')
  await page
    .getByText('Freeze authority was inactive when this forecast was made.', { exact: true })
    .waitFor()
  await freeze.press('Enter')
  assert.ok(await freeze.evaluate((el) => el === document.activeElement))
  const holders = page.getByText('Share held by the top ten holders · 22%', { exact: true })
  await holders.press('Enter')
  await page
    .getByText('The ten largest holders held 22% of the token supply when this forecast was made.', { exact: true })
    .waitFor()
  await capture(page, 'observations-demo')
  await holders.press('Enter')
  await reveal.press('Enter')
  const hide = page.getByRole('button', { name: 'Hide results' })
  assert.equal(await hide.getAttribute('aria-expanded'), 'true')
  assert.equal(await page.locator('canvas').count(), entry.results.length)
  await page.getByRole('button', { name: 'Verify digest' }).click()
  await page.getByText('Fixture digest matches.').waitFor()
  await page.getByText('Receipt identifiers', { exact: true }).press('Enter')
  await page.getByText(entry.id, { exact: true }).waitFor()
  const prices = page
    .locator('details')
    .filter({ has: page.locator(':scope > summary', { hasText: /five-minute prices recorded/ }) })
    .last()
  await prices.locator('summary').press('Enter')
  assert.equal(await prices.locator('tbody tr').count(), 12)
  await prices.getByRole('button', { name: 'Next' }).press('Enter')
  await prices.getByText(/Page 2 of/).waitFor()
  await capture(page, 'revealed-verified-demo')
  await hide.press('Enter')
  assert.ok(await reveal.evaluate((el) => el === document.activeElement))
  assert.equal(await page.locator('canvas').count(), 0)
  await page.getByRole('link', { name: /Forecast ledger/ }).click()
  await page.waitForURL('**/ledger?q=Orchid')
  assert.equal(await page.getByRole('searchbox').inputValue(), 'Orchid')
  await page.goto('about:blank')
  await page.goto(origin + '/#receipt/' + id + '?source=bookmark')
  await page.reload()
  await reveal.waitFor()
  assert.ok(page.url().endsWith('/receipts/' + id + '?source=bookmark'))
  return entry
}

async function auditFailures(page: Page, entry: ReceiptDetail): Promise<void> {
  const id = 'controlled-receipt'
  const path = '**/api/receipts/' + id
  let release!: () => void
  const loading = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(path, async (route) => {
    await loading
    await route.fulfill({ status: 503, json: {} })
  })
  await page.goto(origin + '/#/receipts/' + id)
  await page.getByText('Loading receipt…').waitFor()
  await capture(page, 'loading-fixture')
  release()
  await page.getByText('Could not load this receipt.').waitFor()
  await capture(page, 'retry-fixture')
  await page.unroute(path)
  const live: ReceiptDetail = {
    ...entry,
    id,
    signature: 'L'.repeat(90),
    start: Math.floor(Date.now() / 1000),
    results: [],
    payments: [],
    claims: 0,
    receipt: {
      ...entry.receipt,
      mode: 'live',
      reserve: 1000000,
      name: 'Fixture / SOL',
      mint: 'M'.repeat(140),
      explanationCitations: undefined,
      forecastTrace: undefined,
    },
    settlement: {
      ...entry.settlement,
      status: 'awaiting_outcomes',
      simulated: false,
      shareMicroUsdc: null,
      claimantCount: 0,
      confirmedPaymentCount: 0,
      reason: null,
    },
  }
  await page.route(path, (route) => route.fulfill({ json: live }))
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByRole('heading', { name: live.receipt.name }).waitFor()
  await page.getByText('Receipt identifiers', { exact: true }).press('Enter')
  await page.getByText(live.receipt.mint, { exact: true }).waitFor()
  assert.ok(
    (await page.getByRole('link', { name: live.signature! }).getAttribute('href'))?.endsWith(
      live.signature!,
    ),
  )
  await page.getByRole('button', { name: 'Reveal outcomes' }).click()
  await page.getByText('Awaiting resolution.').waitFor()
  const sign = page.getByRole('button', { name: 'Sign claim' })
  let posts = 0
  await page.route(path + '/claim', (route) => {
    posts++
    return route.abort()
  })
  await sign.click()
  await page.getByText(/Open this receipt in a Solana wallet browser/).waitFor()
  await capture(page, 'disconnected-fixture')
  await page.evaluate(() =>
    Object.assign(window, {
      solana: {
        async connect() {
          throw { code: 4001 }
        },
      },
    }),
  )
  await sign.click()
  await page.getByText('Wallet request cancelled.').waitFor()
  assert.equal(posts, 0)
  await capture(page, 'declined-fixture')
  for (const [content, onchain, expected] of [
    [false, null, 'Digest mismatch'],
    [true, null, 'Digest verified. Mainnet proof unavailable.'],
    [true, false, 'Mainnet commitment mismatch.'],
    [true, true, 'Digest and mainnet commitment verified.'],
  ] as const) {
    await page.route(path + '/verify', (route) => route.fulfill({ json: { content, onchain } }), {
      times: 1,
    })
    await page.getByRole('button', { name: 'Verify digest' }).click()
    await page.getByText(expected, { exact: true }).waitFor()
  }
  await page.route(path + '/verify', (route) => route.fulfill({ status: 503, json: {} }))
  await page.getByRole('button', { name: 'Verify digest' }).click()
  await page.getByText('Verification service unavailable.').waitFor()
  await page.goto(origin + '/#/receipts/missing')
  await page.getByText('Receipt not found.').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Retry' }).count(), 0)
  await capture(page, 'missing-demo')
}

async function auditLegacy(page: Page, orchid: ReceiptDetail): Promise<void> {
  const historical: Entry = JSON.parse(readFileSync('test/fixtures/v1-receipt.json', 'utf8'))
  const legacy = {
    ...historical,
    results: [{ ...orchid.results[0], resolutionTrace: undefined }],
    settlement: { ...orchid.settlement, status: 'no_payout', shareMicroUsdc: null },
  }
  await page.route('**/api/receipts/' + legacy.id, (route) => route.fulfill({ json: legacy }))
  await page.goto(origin + '/#/receipts/' + legacy.id)
  await page.getByRole('heading', { name: historical.receipt.name }).waitFor()
  await page.getByText('Share held by the top ten holders · 22%', { exact: true }).press('Enter')
  await page
    .getByText('Technical details', { exact: true })
    .filter({ visible: true })
    .first()
    .press('Enter')
  await page.getByText('holders.distribution_percentage.top_10', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Reveal outcomes' }).click()
  await page.getByText('Legacy outcome. The saved candles are available below.').waitFor()
  await page.getByText(/Simulation · No payout due/).waitFor()
  await capture(page, 'legacy-fixture')
}

const executablePath =
  process.env.CHROME_PATH ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const browser = await chromium.launch({ executablePath, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const orchid = await auditDemo(page)
  await auditFailures(page, orchid)
  await auditLegacy(page, orchid)
  assert.deepEqual(errors, [])
  console.info(
    'Receipt navigation, replay, identifiers, verification, wallet, retry and responsive captures passed.',
  )
} finally {
  await browser.close()
}
