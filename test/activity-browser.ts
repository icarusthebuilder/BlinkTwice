import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { RunDetail, RunList } from '@receipts/contracts/agent-api'
import type { RatingDetail } from '@receipts/contracts/rating-api'
import { usdc } from '../apps/web/app/features/ratings/rating-format'

export async function auditActivity(page: Page, origin: string): Promise<void> {
  await page.goto(origin)
  const activity = page.getByRole('link', { name: 'Agent activity' })
  await activity.focus()
  await page.keyboard.press('Enter')
  const scan = page.getByRole('link', { name: /^Scan #/ }).first()
  await scan.waitFor()
  const runUrl = await scan.getAttribute('href')
  const tab = await page.context().newPage()
  try {
    await tab.goto(origin + '/' + runUrl)
    const { run }: RunDetail = await (
      await tab.request.get(origin + '/api/agent/runs/' + runUrl!.split('/').pop())
    ).json()
    const decision = run.decisions.find((candidate) => candidate.receipt)!
    await tab
      .getByRole('listitem')
      .filter({ hasText: decision.pool })
      .getByRole('link', { name: 'Open receipt' })
      .first()
      .click()
    await tab.waitForURL('**/ratings/' + decision.receipt)
    await tab.getByText(decision.mint, { exact: true }).first().waitFor()
    await tab.getByText(decision.pool, { exact: true }).first().waitFor()
  } finally {
    await tab.close()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  for (const title of ['Rating resolved', 'Payout sent']) {
    const event = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: title }) })
      .first()
    const label = await event.innerText()
    const link = event.getByRole('link')
    const href = (await link.getAttribute('href'))!
    await link.click()
    const horizon = Number(href.split('horizon=')[1])
    const panel = page.locator('article[data-horizon="' + horizon + '"]:focus')
    await panel.waitFor()
    await page.reload()
    await panel.waitFor()
    const id = href.split('?')[0].split('/').pop()
    const detail: RatingDetail = await (
      await page.request.get(origin + '/api/ratings/' + id)
    ).json()
    const settlement = detail.horizons.find((result) => result.horizon === horizon)!.settlement!
    if (title === 'Rating resolved') {
      for (const score of [settlement.score.agentBrier, settlement.score.benchmarkBrier]) {
        assert.ok(label.includes(String(score)))
        await panel.getByText(String(score), { exact: true }).first().waitFor()
      }
    } else {
      const payment = detail.payments.find(
        (entry) => entry.horizon === horizon && label.includes(entry.wallet),
      )!
      assert.ok(label.includes(usdc(payment.amountMicros)))
      await panel
        .getByText('Simulated payout', { exact: false })
        .filter({ hasText: usdc(payment.amountMicros) })
        .first()
        .waitFor()
    }
    await page.goto(origin + '/#/activity')
    await scan.waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await scan.click()
  await page.getByRole('heading', { name: 'Candidate decisions' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto(origin + '/#/activity/runs/unknown')
  await page.getByText('Scan run not found.').waitFor()
  await auditActivityRecovery(page, origin)
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function auditActivityRecovery(page: Page, origin: string): Promise<void> {
  const { items }: RunList = await (await page.request.get(origin + '/api/agent/runs')).json()
  const run = { ...items[0], status: 'partial' as const, candidates: 0, confirmed: 0 }
  const event = JSON.stringify({ mode: 'demo', id: run.id, status: run.status, confirmed: 0 })
  let connections = 0
  let reads = 0
  let releaseReplay!: () => void
  const replay = new Promise<void>((resolve) => {
    releaseReplay = resolve
  })
  await page.route('**/api/agent/runs?limit=20', (route) => {
    reads++
    return route.fulfill({ json: { mode: 'demo', items: reads === 1 ? [] : [run] } })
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
            mint: 'resumed-mint',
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
  await page.getByText('No scans recorded yet.').waitFor()
  releaseReplay()
  await page.getByRole('link', { name: 'Scan #' + run.id }).waitFor()
  await page.getByText('Candidates 0 · Confirmed 0').waitFor()
  await page.getByText('Feed · Reconnecting').waitFor()
  await page.getByText(/resumed-mint/).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Run finished' }).count(), 1)
  assert.equal(reads, 2)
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
  await page.getByRole('link', { name: 'Run finished' }).click()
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
  await page
    .getByText('Candidates — · Eligible — · Rated ' + run.rated + ' · Confirmed 0')
    .waitFor()
  await page.unroute(path)
  await page.unroute('**/api/feed')
  await page.unroute('**/api/agent/runs?limit=20')
}
