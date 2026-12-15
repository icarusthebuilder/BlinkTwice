import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { RunDetail, RunList } from '@receipts/contracts/agent-api'
import type { RatingDetail } from '@receipts/contracts/rating-api'
import { usdc } from '../apps/web/app/features/ratings/rating-format'
import { auditScan } from './scan-browser'

export async function auditActivity(page: Page, origin: string): Promise<void> {
  await page.goto(origin)
  const activity = page.getByRole('link', { name: 'Agent activity' })
  await activity.focus()
  await page.keyboard.press('Enter')
  const scan = page.getByRole('link', { name: /^Scan #/ }).first()
  await scan.waitFor()
  await activity.hover()
  await activity.evaluate(async (link) => {
    await Promise.all(link.getAnimations().map((animation) => animation.finished))
  })
  const activeColors = await activity.evaluate((link) => {
    const style = getComputedStyle(link)
    return [style.color, style.backgroundColor]
  })
  assert.deepEqual(activeColors, ['rgb(255, 255, 255)', 'rgb(25, 28, 27)'])
  const runUrl = await scan.getAttribute('href')
  const tab = await page.context().newPage()
  try {
    await tab.goto(origin + '/' + runUrl)
    const { run }: RunDetail = await (
      await tab.request.get(origin + '/api/agent/runs/' + runUrl!.split('/').pop())
    ).json()
    const decision = run.decisions.find((candidate) => candidate.receipt)!
    const receiptLink = tab
      .getByRole('listitem')
      .filter({ hasText: decision.pool })
      .getByRole('link', { name: 'Open receipt' })
      .first()
    await receiptLink.focus()
    await tab.keyboard.press('Enter')
    await tab.waitForURL('**/ratings/' + decision.receipt)
    await tab.getByText('Receipt hash and transaction', { exact: true }).click()
    await tab.getByText(decision.mint, { exact: true }).first().waitFor()
    await tab.getByText(decision.pool, { exact: true }).first().waitFor()
    await tab.goBack()
    await tab.getByRole('heading', { name: 'Scan #' + run.id, exact: true }).waitFor()
  } finally {
    await tab.close()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  for (const title of ['forecast settled', 'Payout simulated']) {
    const event = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: title }) })
      .first()
    const label = await event.innerText()
    const link = event.getByRole('link')
    const href = (await link.getAttribute('href'))!
    await link.click()
    const horizon = Number(href.split('horizon=')[1])
    const panel = page.locator('article[data-horizon="' + horizon + '"]')
    await panel.waitFor()
    assert.ok(await panel.evaluate((el) => document.activeElement === el))
    await page.reload()
    await panel.waitFor()
    assert.ok(await panel.evaluate((el) => document.activeElement === el))
    const id = href.split('?')[0].split('/').pop()
    const detail: RatingDetail = await (
      await page.request.get(origin + '/api/ratings/' + id)
    ).json()
    const settlement = detail.horizons.find((result) => result.horizon === horizon)!.settlement!
    if (title === 'forecast settled') {
      await panel.locator('summary').click()
      for (const score of [settlement.score.agentBrier, settlement.score.benchmarkBrier]) {
        assert.ok(!label.includes(String(score)))
        await panel.getByText(String(score), { exact: true }).first().waitFor()
      }
    } else {
      const payment = detail.payments.find(
        (entry) =>
          entry.horizon === horizon &&
          label.includes(usdc(entry.amountMicros).replace('devnet', 'test')),
      )!
      assert.ok(!label.includes(payment.wallet))
      await panel
        .locator('.payout')
        .filter({ hasText: 'Simulated payout' })
        .getByText(usdc(payment.amountMicros).replace('devnet', 'test'))
        .waitFor()
    }
    await page.goto(origin + '/#/activity')
    await scan.waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await scan.click()
  await page.getByRole('heading', { name: 'Candidate decisions' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goBack()
  await scan.waitFor()
  await page.goto(origin + '/#/activity/runs/unknown')
  await page.getByText('Scan run not found.').waitFor()
  await auditActivityRecovery(page, origin)
  await auditScan(page, origin)
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function auditActivityRecovery(page: Page, origin: string): Promise<void> {
  const { items }: RunList = await (await page.request.get(origin + '/api/agent/runs')).json()
  const run = {
    ...items[0],
    status: 'partial' as const,
    candidates: 0,
    eligible: null,
    rated: 0,
    confirmed: 0,
  }
  const event = JSON.stringify({ mode: 'demo', id: run.id, status: run.status, confirmed: 0 })
  let connections = 0
  let reads = 0
  let releaseReplay!: () => void
  const replay = new Promise<void>((resolve) => {
    releaseReplay = resolve
  })
  let releaseHistory!: () => void
  const pendingHistory = new Promise<void>((resolve) => {
    releaseHistory = resolve
  })
  await page.route('**/api/agent/runs?limit=20', async (route) => {
    reads++
    if (reads === 1) {
      await pendingHistory
      return route.fulfill({ status: 503 })
    }
    return route.fulfill({ json: { mode: 'demo', items: reads === 2 ? [] : [run] } })
  })
  await page.route('**/api/feed', async (route) => {
    await replay
    connections++
    const next =
      connections > 1
        ? 'id: 78\nevent: rating.created\ndata: ' +
          JSON.stringify({
            mode: 'demo',
            id: 'fixture',
            mint: 'resumed-mint' + 'x'.repeat(180),
            grade: 'B',
            p24h: 0.4,
          }) +
          '\n\n'
        : ''
    return route.fulfill({
      contentType: 'text/event-stream',
      body: 'retry: 500\nid: 77\nevent: run.finished\ndata: ' + event + '\n\n' + next,
    })
  })
  await page.goto(origin + '/#/activity')
  await page.getByText('Loading scans…').waitFor()
  releaseHistory()
  await page.getByText('Could not load scan history.').waitFor()
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByText('No scans recorded yet.').waitFor()
  releaseReplay()
  await page.getByRole('link', { name: 'Scan #' + run.id, exact: true }).waitFor()
  const stages = page.locator('.stages')
  assert.deepEqual(await stages.locator('dd').allTextContents(), ['0', 'Unavailable', '0', '0'])
  await page.getByText('Feed · Reconnecting').waitFor()
  await page.getByText('Token forecast published').waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'Scan #' + run.id + ' partially completed' }).count(),
    1,
  )
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.equal(reads, 3)
  const path = '**/api/agent/runs/' + run.id
  await page.route(path, (route) =>
    route.fulfill({
      json: {
        mode: 'demo',
        run: {
          ...run,
          feeds: [{ source: 'new pools', issue: 'unavailable' }],
          decisions: [
            {
              mint: 'demo-mint',
              pool: 'demo-pool',
              outcome: 'filtered',
              source: 'new pools',
              reason: 'below threshold',
            },
          ],
        },
      },
    }),
  )
  await page.getByRole('link', { name: 'Scan #' + run.id + ' partially completed' }).click()
  await page.getByText('below threshold').waitFor()
  assert.equal(await page.getByRole('link', { name: 'Open receipt' }).count(), 0)
  assert.ok(connections >= 2)
  const before = connections
  await page.waitForTimeout(650)
  assert.equal(connections, before)
  await page.unroute(path)
  await page.route(path, (route) =>
    route.fulfill({
      json: {
        mode: 'demo',
        run: {
          ...run,
          status: 'failed',
          error: 'Discovery failed',
          candidates: null,
          eligible: null,
          feeds: [],
          decisions: [],
        },
      },
    }),
  )
  await page.reload()
  await page.getByText('Discovery failed').waitFor()
  await page.getByText('No candidate decisions recorded.').waitFor()
  assert.deepEqual(await page.locator('.progression dd').allTextContents(), [
    'Unavailable',
    'Unavailable',
    String(run.rated),
    '0',
  ])
  await page.unroute(path)
  await page.unroute('**/api/feed')
  await page.unroute('**/api/agent/runs?limit=20')
}
