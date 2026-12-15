import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import type { Scorecard } from '../apps/web/app/api/scorecard'
import type { LedgerFeed } from '../apps/web/app/api/ledger'

const origin = process.env.RECEIPTS_TEST_URL || 'http://127.0.0.1:3000'
const widths = [1440, 768, 390]
async function capture(page: Page, state: string): Promise<void> {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.CAPTURE_SCORECARD !== '1') return
  await page.screenshot({
    path:
      'docs/design/redesign/scorecard/after-' + page.viewportSize()!.width + '-' + state + '.png',
    fullPage: true,
  })
}

async function auditNavigation(page: Page): Promise<void> {
  await page.goto(origin + '/#/ratings')
  await page.getByRole('heading', { name: /Token risk ratings/i }).waitFor()
  const menu = page.getByRole('button', { name: 'Open navigation' })
  if (await menu.isVisible()) await menu.press('Enter')
  await page.getByRole('link', { name: 'Scorecard', exact: true }).press('Enter')
  await page.getByRole('table', { name: 'Benchmark comparison' }).waitFor()
  await page.locator('#mobile-navigation').waitFor({ state: 'detached' })
  await page.getByLabel('Methodology', { exact: true }).focus()
  await capture(page, 'all-demo')
  const selector = page.getByRole('combobox')
  const version = await selector.locator('option').last().innerText()
  const filtered = page.waitForResponse((response) =>
    response.url().endsWith('/api/scorecard?version=' + encodeURIComponent(version)),
  )
  await selector.selectOption(version)
  assert.ok((await filtered).ok())
  await page.getByRole('table').waitFor()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: /Download holdout/ }).press('Enter')
  const file = await download
  assert.equal(file.suggestedFilename(), 'calibration.json')
  assert.equal(file.url(), origin + '/api/calibration?version=' + encodeURIComponent(version))
  assert.equal(JSON.parse(readFileSync((await file.path())!, 'utf8')).horizons.length, 2)
  await page.getByText('review/2026-12-04', { exact: true }).press('Enter')
  await page.getByText('Original publication', { exact: true }).first().press('Enter')
  await page.locator('pre:visible').waitFor()
  await capture(page, 'filtered-archive-demo')
  await page.getByRole('link', { name: 'Copper / SOL' }).press('Enter')
  await page.getByRole('heading', { name: 'Copper / SOL' }).waitFor()
  await page.goBack()
  await page.getByRole('heading', { name: 'Scorecard' }).waitFor()
}

async function auditFixtures(page: Page): Promise<void> {
  const feed: LedgerFeed = await (await page.request.get(origin + '/api/ledger')).json()
  const original: Scorecard = await (await page.request.get(origin + '/api/scorecard')).json()
  const longVersion = 'version-' + 'x'.repeat(140)
  const legacyId = 'review/' + 'x'.repeat(160)
  await page.route('**/api/ledger', (route) =>
    route.fulfill({
      json: {
        ...feed,
        entries: feed.entries.map((entry) => ({ ...entry, version: longVersion })),
        publications: [
          {
            id: legacyId,
            signature: 'fixture-signature',
            body: { decision: 'Retain the published method' },
          },
        ],
      },
    }),
  )
  const horizons = original.horizons.map((row) => ({
    ...row,
    total: 3,
    scored: row.horizon === 6 ? 1 : 0,
    pending: row.horizon === 6 ? 1 : 2,
    unresolved: 1,
    meanBrier: row.horizon === 6 ? 0 : null,
    matched: 0,
    agentAccuracy: null,
    benchmarkAccuracy: null,
    agentCorrect: 0,
    benchmarkCorrect: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    missingBenchmark: row.horizon === 6 ? 1 : 0,
  }))
  let fixture: Scorecard = { ...original, horizons: [] }
  let unavailable = true
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/scorecard*', async (route) => {
    await hold
    await route.fulfill(unavailable ? { status: 503, json: {} } : { json: fixture })
  })
  await page.goto(origin + '/#scorecard')
  await page.reload()
  await page.getByText('Loading scorecard…').waitFor()
  await capture(page, 'loading-fixture')
  release()
  await page.getByText('Could not load the scorecard.').waitFor()
  await capture(page, 'error-fixture')
  unavailable = false
  await page.getByRole('button', { name: 'Retry' }).press('Enter')
  await page.getByText('No confirmed receipts for this selection.').waitFor()
  await capture(page, 'empty-fixture')
  fixture = { ...original, horizons }
  await page.getByRole('combobox').selectOption(longVersion)
  await page.getByRole('region', { name: '6 hours' }).getByText('0', { exact: true }).waitFor()
  await page.getByRole('region', { name: '24 hours' }).getByText('Unavailable').waitFor()
  assert.deepEqual(
    await page
      .getByRole('row', { name: /^Scored without GT/ })
      .getByRole('cell')
      .allInnerTexts(),
    ['1', '0'],
  )
  await page.getByText(legacyId, { exact: true }).press('Enter')
  await page.getByText(/Archived daily review · Retain/).waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'Mainnet commitment' }).getAttribute('href'),
    'https://explorer.solana.com/tx/fixture-signature',
  )
  await capture(page, 'partial-legacy-fixture')
}

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const browser = await chromium.launch({ executablePath })
try {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    page.setDefaultTimeout(8000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await auditNavigation(page)
    await auditFixtures(page)
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.info(
    'Scorecard navigation, calibration, archives and fixture states passed at all three widths.',
  )
} finally {
  await browser.close()
}
