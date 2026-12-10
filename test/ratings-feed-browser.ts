import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page } from 'playwright-core'
import type { RatingList } from '@receipts/contracts/rating-api'

export async function auditRatingsFeed(page: Page, origin: string): Promise<void> {
  const list: RatingList = await (await page.request.get(origin + '/api/ratings')).json()
  const existing = list.items.find((rating) => rating.status === 'open')!
  const rated = list.items.find((rating) => rating.status === 'settled')!
  const newlyIssued = { ...rated, status: 'open' as const }
  let snapshot: RatingList = { mode: 'demo', items: [existing] }
  let unavailable = false
  let reads = 0
  let stream: ServerResponse | undefined
  let blockReconnect = false
  const server = createServer((_req, res) => {
    stream = res
    if (blockReconnect) return
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' })
    res.write('retry: 200\n\n')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const feedUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/feed'
  let releaseRead!: () => void
  const firstRead = new Promise<void>((resolve) => {
    releaseRead = resolve
  })
  const ratingLinks = page.locator('.rating-row .token-link')
  const newCard = page
    .getByRole('article')
    .filter({ has: page.locator('a.token-link[href$="/' + rated.id + '"]') })
  try {
    await page.goto('about:blank')
    await page.route('**/api/feed', (route) =>
      route.fulfill({ status: 307, headers: { Location: feedUrl } }),
    )
    await page.route('**/api/ratings', async (route) => {
      const captured = snapshot
      if (++reads === 1) {
        await firstRead
      }
      await route.fulfill(unavailable ? { status: 503, json: {} } : { json: captured })
    })
    const reading = page.waitForRequest(origin + '/api/ratings')
    await page.goto(origin + '/#/ratings', { waitUntil: 'domcontentloaded' })
    await reading
    await page.getByText('Feed · Connected', { exact: true }).waitFor()
    const created =
      'id: 1\nevent: rating.created\ndata: ' +
      JSON.stringify({ ...newlyIssued, mode: 'demo' }) +
      '\n\n'
    snapshot = { ...snapshot, items: [newlyIssued, existing] }
    stream!.write(created + created)
    releaseRead()
    await newCard.getByText('Active rating', { exact: true }).waitFor()
    assert.deepEqual(
      await ratingLinks.evaluateAll((links) =>
        links.map((link) => link.getAttribute('href')?.split('/').pop()),
      ),
      [rated.id, existing.id],
    )

    unavailable = true
    stream!.write(created)
    await page.getByText('Could not refresh ratings.').waitFor()
    assert.equal(await ratingLinks.count(), 2)
    unavailable = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByText('Could not refresh ratings.').waitFor({ state: 'hidden' })

    blockReconnect = true
    stream!.end()
    await page.getByText(/Feed · Reconnecting/).waitFor()
    await newCard.getByText('Active rating', { exact: true }).waitFor()
    snapshot = { ...snapshot, items: [rated, existing] }
    blockReconnect = false
    // A native reconnect may already be waiting for response headers.
    if (stream && !stream.headersSent) {
      stream.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Access-Control-Allow-Origin': '*',
      })
      stream.write(': resumed\n\n')
    }
    await newCard.getByText('Settled rating', { exact: true }).waitFor()
    snapshot = { ...snapshot, items: [{ ...existing, status: 'settled' }, rated] }
    const resolved = {
      mode: 'demo',
      id: existing.id,
      horizon: 24,
      y: 1,
      brierAgent: 0.4,
      brierBaseline: 0.3,
    }
    stream!.write('id: 2\nevent: rating.resolved\ndata: ' + JSON.stringify(resolved) + '\n\n')
    await page.getByText('Settled rating', { exact: true }).nth(1).waitFor()
    assert.ok((await ratingLinks.last().getAttribute('href'))?.endsWith('/' + rated.id))
    const citation = newCard.getByRole('listitem').first().getByRole('link')
    const citedValue = await citation.innerText()
    await citation.click()
    await page.waitForURL('**/ratings/' + rated.id + '?citation=1')
    await page.locator('li[data-citation]:focus').getByText(citedValue, { exact: true }).waitFor()
  } finally {
    releaseRead()
    await page.unroute('**/api/feed')
    await page.unroute('**/api/ratings')
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
