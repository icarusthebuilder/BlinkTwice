import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import bs58 from 'bs58'
import type { Page } from 'playwright-core'
import { Ledger } from '@receipts/engine/ledger'
import { api } from './nitro-http'
import { clockMarket, demoStart } from '@receipts/engine/demo/rating-market'
import { RatingWorker } from '@receipts/engine/v2/lifecycle-worker'
import { ratingIssuanceStore } from '@receipts/engine/v2/issued-receipt'

export async function auditRatingClaim(page: Page, origin: string): Promise<void> {
  const ledger = new Ledger(':memory:')
  let at = demoStart
  const clock = () => at
  const routes = api(ledger, 'live', { clock })
  const keys = generateKeyPairSync('ed25519')
  const address = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  try {
    await new RatingWorker(
      ledger,
      clockMarket(clock),
      {
        balance: async () => 2_000_000,
        pay: async () => assert.fail(),
        ratingIssuer: {
          advance: async (id) => {
            ratingIssuanceStore(ledger).confirm(id, at, 'fixture')
          },
        },
      },
      clock,
      null,
    ).scan()
    const id = String(ledger.db.prepare('SELECT id FROM issued_ratings').get()!.id)
    const pattern = '**/api/ratings/' + id + '**'
    let posts = 0
    let loseResponse = false
    await page.route(pattern, async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const response = await routes.request(path, {
        method: request.method(),
        headers: request.headers(),
        body: request.postData() ?? undefined,
      })
      if (request.method() === 'POST') {
        posts++
        if (loseResponse) {
          loseResponse = false
          return route.abort()
        }
      }
      await route.fulfill({ status: response.status, json: await response.json() })
    })
    await page.clock.install({ time: new Date(at * 1000) })
    await page.goto(origin + '/#/ratings/' + id)
    const button = page.getByRole('button', { name: 'Sign claim' })
    await button.click()
    await page.getByText(/connect a wallet extension/).waitFor()
    await page.exposeFunction('signTestClaim', (bytes: number[]) =>
      Array.from(sign(null, Buffer.from(bytes), keys.privateKey)),
    )
    await page.evaluate((wallet) => {
      const signBytes = (window as Window & { signTestClaim?(bytes: number[]): Promise<number[]> })
        .signTestClaim
      if (!signBytes) throw new Error('Test wallet signer unavailable')
      let cancel = true
      Object.assign(window, {
        solana: {
          async connect() {
            return { publicKey: wallet }
          },
          async signMessage(message: Uint8Array) {
            if (cancel) {
              cancel = false
              throw { code: 4001 }
            }
            return { signature: Uint8Array.from(await signBytes([...message])) }
          },
        },
      })
    }, address)
    await button.click()
    await page.getByText('Wallet request cancelled.').waitFor()
    assert.equal(posts, 0)
    loseResponse = true
    await button.click()
    await page.getByText('Could not confirm the claim. Retry to check.').waitFor()
    assert.equal(posts, 1)
    assert.equal(ledger.db.prepare('SELECT wallet FROM rating_claims').get()?.wallet, address)
    await button.click()
    await page.getByText('Claim registered for ' + address + '.').waitFor()
    assert.equal(posts, 2)
    assert.equal(ledger.db.prepare('SELECT COUNT(*) AS n FROM rating_claims').get()?.n, 1)
    await page.reload()
    await button.waitFor()
    at += 1800
    await page.clock.fastForward(1800_000)
    await page.getByText('Claims are closed for this rating.').waitFor()
    assert.equal(await button.count(), 0)
    await page.unroute(pattern)
  } finally {
    ledger.db.close()
  }
}
