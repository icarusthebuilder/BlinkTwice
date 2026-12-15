// Captures the README screenshots from a running server.
// Usage: npm start (in another terminal), then npm run screenshots
// Set RECEIPTS_TEST_URL to capture another deployment, such as the live app.
import { existsSync, mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
if (!executablePath) throw Error('Set CHROME_PATH to the Chrome executable')
const origin = process.env.RECEIPTS_TEST_URL || 'http://127.0.0.1:4310'

async function settle(page: Page): Promise<void> {
  // The live feed keeps a connection open, so wait for the loading notices instead of network idle.
  await page.waitForTimeout(500)
  await page.waitForFunction(() => !/Loading [a-z ]+…|Loading [a-z ]+\.\.\.|Fetching pools/.test(document.body.innerText), null, {
    timeout: 60000,
  })
  await page.waitForTimeout(1200)
}

const browser = await chromium.launch({ executablePath, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  mkdirSync('docs/images', { recursive: true })
  const { items } = (await (await page.request.get(origin + '/api/ratings')).json()) as {
    items: { id: string; status: string }[]
  }
  const rating = items.find((item) => item.status === 'settled') ?? items[0]
  if (!rating) throw Error('No ratings to capture')

  await page.goto(origin + '/#/')
  await settle(page)
  await page.screenshot({ path: 'docs/images/ratings.png' })

  await page.goto(origin + '/#/ratings/' + rating.id)
  await settle(page)
  await page.screenshot({ path: 'docs/images/rating.png', fullPage: true })

  await page.goto(origin + '/#/market')
  await settle(page)
  await page.screenshot({ path: 'docs/images/live-pools.png' })

  await page.goto(origin + '/#/track-record')
  await settle(page)
  await page.screenshot({ path: 'docs/images/track-record.png', fullPage: true })
  console.info('Saved docs/images/ratings.png, rating.png, live-pools.png and track-record.png')
} finally {
  await browser.close()
}
