import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { TrackRecordResponse } from '@receipts/contracts/rating-api'

export async function auditTrackRecord(page: Page, origin: string): Promise<void> {
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(origin + '/#/ratings')
    await page.getByRole('link', { name: 'Compare all committed ratings' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 24h' }).waitFor()
    const sixHours = page.getByRole('button', { name: '6h' })
    await sixHours.focus()
    await page.keyboard.press('Space')
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 6h' }).waitFor()
    assert.equal(await sixHours.getAttribute('aria-pressed'), 'true')
    assert.ok(await sixHours.evaluate((button) => document.activeElement === button))
    await page.keyboard.press('Tab')
    assert.equal(
      await page
        .locator(':focus')
        .textContent()
        .then((label) => label?.trim()),
      '24h',
    )
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('link', { name: /^Inspect receipt / }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Forecast evidence' }).waitFor()
    await page.goBack()
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 6h' }).waitFor()
    await page.getByRole('link', { name: 'Daily reviews' }).focus()
    await page.keyboard.press('Enter')
    await page.waitForURL('**/#/reviews')
    await page.goBack()
    await page.getByRole('heading', { name: '1 of 2 forecasts scored at 6h' }).waitFor()
  }

  const endpoint = '**/api/ratings/track-record?*'
  const empty: TrackRecordResponse = {
    mode: 'demo',
    horizon: 24,
    counts: { rated: 0, scored: 0, pending: 0, unresolved: 0 },
    comparison: { wins: 0, ties: 0, losses: 0 },
    paidMicros: 0,
    agent: null,
    benchmark: null,
    skill: null,
    daily: [],
    misses: [],
    grades: [],
    calibration: [],
  }
  let fixture = empty
  let unavailable = true
  let releaseRequest!: () => void
  const holdRequest = new Promise<void>((resolve) => {
    releaseRequest = resolve
  })
  await page.route(endpoint, async (route) => {
    await holdRequest
    await route.fulfill(unavailable ? { status: 503, json: {} } : { json: fixture })
  })
  try {
    await page.goto(origin + '/#/track-record')
    await page.getByText('Loading track record…').waitFor()
    releaseRequest()
    await page.getByText('Could not load the track record.').waitFor()
    unavailable = false
    await page.getByRole('button', { name: 'Retry' }).focus()
    await page.keyboard.press('Enter')
    await page.getByText('No scored forecasts yet.').waitFor()
    assert.deepEqual(await page.locator('.score-pair dd').allTextContents(), ['—', '—'])
    fixture = {
      ...empty,
      counts: { scored: 1, rated: 3, pending: 1, unresolved: 1 },
      agent: 0,
      benchmark: 0,
      comparison: { wins: 0, ties: 1, losses: 0 },
      daily: [{ day: '2026-12-15', n: 1, agent: 0, benchmark: 0 }],
      calibration: [{ min: 0, max: 0.1, n: 1, meanProbability: 0, observed: 0 }],
      grades: [{ grade: 'A', n: 1, collapsed: 0, observed: 0 }],
    }
    await page.reload()
    await page.getByText('1 pending · 1 unresolved').waitFor()
    assert.deepEqual(await page.locator('.score-pair dd').allTextContents(), ['0', '0'])
    await page.getByRole('table', { name: 'Grade breakdown' }).getByText('0.0%').waitFor()
    fixture = {
      ...fixture,
      agent: 0.01,
      benchmark: 0.04,
      skill: 0.75,
      comparison: { wins: 1, ties: 0, losses: 0 },
      daily: [{ day: '2026-12-15', n: 1, agent: 0.01, benchmark: 0.04 }],
      calibration: [{ min: 0.1, max: 0.2, n: 1, meanProbability: 0.1, observed: 0 }],
    }
    await page.reload()
    await page.getByText('75.0%', { exact: true }).waitFor()
    assert.deepEqual(await page.locator('.score-pair dd').allTextContents(), ['0.01', '0.04'])
  } finally {
    releaseRequest()
    await page.unroute(endpoint)
  }
}
