import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import type { Scorecard } from '../apps/web/app/api/scorecard'
import { percent } from '../apps/web/app/theme/format'
import { formatLoss } from '../apps/web/app/features/track-record/format-loss'

export async function auditOrchid(page: Page): Promise<void> {
  assert.equal(await page.getByText('24h · collapse').count(), 0)
  await page.getByText('Share held by the top ten holders · 22%', { exact: true }).click()
  await page.getByText('Technical details', { exact: true }).filter({ visible: true }).first().click()
  await page.getByText('holders.distribution_percentage.top_10', { exact: true }).waitFor()
  await page
    .locator('details[open]')
    .getByText('/fixture/tokens/fixture-mint-0/info', { exact: true })
    .waitFor()
  const pendingDownload = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download receipt' }).click()
  const download = await pendingDownload
  const directory = mkdtempSync(join(tmpdir(), 'receipt-replay-'))
  try {
    const path = join(directory, download.suggestedFilename())
    await download.saveAs(path)
    for (const flag of ['--forecast-only', '--outcomes-only']) {
      const report = execFileSync(
        process.execPath,
        ['--import', 'tsx', 'apps/agent/verify.ts', path, flag],
        { encoding: 'utf8' },
      )
      assert.match(
        report,
        flag === '--forecast-only'
          ? /forecast and explanation citations reproduced/
          : /24h collapse \(resolution trace reproduced\)/,
      )
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

export async function auditScorecard(page: Page, origin: string): Promise<void> {
  const selector = page.getByLabel('Methodology', { exact: true })
  const version = await selector.locator('option').last().innerText()
  const url = '/api/scorecard?version=' + encodeURIComponent(version)
  await page.route('**/api/scorecard?*', (route) => route.fulfill({ status: 503, json: {} }))
  await selector.selectOption(version)
  await page.getByText('Could not load the scorecard.').waitFor()
  await page.unroute('**/api/scorecard?*')
  const retry = page.waitForResponse((response) => response.url() === origin + url)
  await page.getByRole('button', { name: 'Retry' }).click()
  const expected: Scorecard = await (await retry).json()
  assert.equal(expected.horizons.length, 2)
  const table = page.getByRole('table', { name: 'Benchmark comparison' })
  for (const [index, row] of expected.horizons.entries()) {
    const card = page.getByRole('region', { name: row.horizon + ' hours' })
    await card.getByText(formatLoss(row.meanBrier), { exact: true }).waitFor()
    await card.getByText(row.scored + ' of ' + row.total).waitFor()
    await card.getByText(row.pending + ' pending · ' + row.unresolved + ' unresolved').waitFor()
    const cell = (label: string) =>
      table
        .getByRole('row', { name: new RegExp('^' + label) })
        .getByRole('cell')
        .nth(index)
    for (const [label, rate, correct] of [
      ['BlinkTwice accuracy', row.agentAccuracy, row.agentCorrect],
      ['GT accuracy', row.benchmarkAccuracy, row.benchmarkCorrect],
    ] as const) {
      assert.equal(
        (await cell(label).innerText()).replace(/\s+/g, ' ').trim(),
        rate === null
          ? 'Unavailable'
          : percent(rate) + ' ' + correct + '/' + row.matched + ' correct',
      )
    }
    for (const [label, count] of [
      ['Matched receipts', row.matched],
      ['BlinkTwice wins', row.wins],
      ['GT wins', row.losses],
      ['Ties', row.ties],
      ['Scored without GT', row.missingBenchmark],
    ] as const)
      assert.equal(await cell(label).innerText(), String(count))
  }
  assert.equal(
    await page.getByRole('link', { name: /calibration bins/ }).getAttribute('href'),
    '/api/calibration?version=' + version,
  )
  await page.getByText('review/2026-12-04', { exact: true }).click()
  await page.getByText(/2 scored · 1 missed/).waitFor()
  await page.getByRole('link', { name: 'Copper / SOL' }).click()
  await page.getByRole('button', { name: 'Reveal outcomes' }).click()
  await page.getByRole('heading', { name: '24h · unresolved' }).waitFor()
  await page.getByText('Missing candle intervals', { exact: true }).first().click()
  await page
    .getByText('2026-12-02 00:30 UTC through 2026-12-02 00:50 UTC (inclusive opening times)')
    .first()
    .waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.goBack()
  await page.getByRole('heading', { name: 'Scorecard' }).waitFor()
}
