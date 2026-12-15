import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { RunDetail } from '@receipts/contracts/agent-api'

export async function auditScan(page: Page, origin: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(origin)
  await page.getByRole('link', { name: 'Agent activity' }).press('Enter')
  await page
    .getByRole('link', { name: /^Scan #/ })
    .first()
    .press('Enter')
  const heading = page.getByRole('heading', { name: /^Scan #/ })
  await heading.waitFor()
  const runId = page.url().split('/').pop()
  const path = '**/api/agent/runs/' + runId
  const detail: RunDetail = await (
    await page.request.get(origin + '/api/agent/runs/' + runId)
  ).json()
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.CAPTURE_SCAN === '1') {
      await page.screenshot({
        path: 'docs/design/redesign/scan/after-' + width + '-demo.png',
        fullPage: true,
      })
    }
  }
  const receipt = page.getByRole('link', { name: 'Open receipt' }).first()
  await receipt.press('Enter')
  await page.waitForURL(
    '**/ratings/' + detail.run.decisions.find((decision) => decision.receipt)!.receipt,
  )
  await page.goBack()
  await heading.waitFor()
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const longId = 'fixture' + 'X'.repeat(210)
  let loads = 0
  await page.route(path, async (route) => {
    if (++loads === 1) {
      await hold
      return route.fulfill({ status: 503 })
    }
    return route.fulfill({
      json: {
        mode: 'live',
        run: {
          ...detail.run,
          status: 'partial',
          eligible: null,
          rated: 0,
          confirmed: 0,
          feeds: [{ source: '/fixture/' + longId, issue: 'malformed_row' }],
          decisions: [
            {
              mint: longId,
              pool: longId,
              outcome: 'not_attempted',
              reason: 'scan_limit',
              source: 'new_pools',
              fallbackReason: 'provider_failure',
              analystMode: 'fallback',
            },
          ],
        },
      },
    })
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('Loading scan…').waitFor()
  release()
  await page.getByText('Could not load scan run.').waitFor()
  await page.getByRole('button', { name: 'Retry' }).press('Enter')
  await page.getByText('Live forecasts · Solana mainnet').waitFor()
  await page.getByText('The analyst provider could not complete the request.').waitFor()
  await page.getByText('The scan reached its candidate limit.').waitFor()
  assert.deepEqual(await page.locator('.progression dd').allTextContents(), [
    String(detail.run.candidates),
    'Unavailable',
    '0',
    '0',
  ])
  assert.equal(await receipt.count(), 0)
  for (const summary of ['Candidate identifiers', 'Source paths and scan ID']) {
    await page.getByText(summary, { exact: true }).press('Enter')
  }
  assert.equal(await page.getByText(longId, { exact: true }).first().isVisible(), true)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.unroute(path)
  await page.route(path, (route) =>
    route.fulfill({
      json: {
        ...detail,
        run: {
          ...detail.run,
          decisions: [{ ...detail.run.decisions[0], analystMode: 'codex', fallbackReason: null }],
        },
      },
    }),
  )
  await page.reload()
  await page.getByText(/Analyst.*Codex/).waitFor()
  await page.unroute(path)
}
