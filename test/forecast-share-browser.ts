import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import type { RatingDetail, RatingList } from '@receipts/contracts/rating-api'
import { percent } from '../apps/web/app/theme/format'

export async function auditForecastShare(page: Page, origin: string): Promise<void> {
  const ratings: RatingList = await (await page.request.get(origin + '/api/ratings')).json()
  const settled = ratings.items.find((rating) => rating.status === 'settled')!
  const path = '/api/ratings/' + settled.id
  const detail: RatingDetail = await (await page.request.get(origin + path)).json()
  const receipt = origin + '/#/ratings/' + detail.id
  const context = page.context()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const button = page.getByRole('button', { name: 'Copy forecast' })
  const { grade, p6h, p24h } = detail.analyst.rating
  const secondLine = `Grade ${grade} · Collapse forecast: 6h ${percent(p6h)} / 24h ${percent(p24h)}`
  for (const [input, expected, focus] of [
    ['?citation=1&extra=drop', '?citation=1', '[data-citation="1"]'],
    ['?citation=1&horizon=24', '?horizon=24', '[data-horizon="24"]'],
    ['?horizon=99&citation=999999', '', ''],
  ]) {
    await page.goto('about:blank')
    await page.goto(receipt + input)
    await button.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('status').filter({ hasText: 'Forecast copied' }).waitFor()
    const lines = (await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)
    assert.deepEqual(lines, [
      'BlinkTwice · Demo · Mint ' + detail.receipt.mint,
      secondLine,
      receipt + expected,
    ])
    const recipient = await context.newPage()
    try {
      await recipient.goto(lines[2])
      await recipient.getByRole('heading', { name: 'Collapse forecast' }).waitFor()
      if (focus) await recipient.locator(focus + ':focus').waitFor()
      await recipient.getByText('Receipt hash and transaction', { exact: true }).click()
      await recipient.getByText(detail.receipt.mint, { exact: true }).first().waitFor()
    } finally {
      await recipient.close()
    }
  }
  await context.clearPermissions()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const status of ['open', 'pending', 'rejected'] as const) {
    await page.route('**' + path, (route) =>
      route.fulfill({ json: { ...detail, mode: 'live', status } }),
    )
    await page.reload()
    await page.getByRole('heading', { name: 'Forecast evidence' }).waitFor()
    if (status === 'open') {
      await page.evaluate(() => {
        const denied = new DOMException('Clipboard permission denied', 'NotAllowedError')
        Object.defineProperty(navigator.clipboard, 'writeText', {
          value: Promise.reject.bind(Promise, denied),
        })
      })
      await button.click()
      const field = page.getByRole('textbox', { name: 'Copy the selected forecast text' })
      const text = ['BlinkTwice · Live · Mint ' + detail.receipt.mint, secondLine, receipt].join('\n')
      assert.equal(await field.inputValue(), text)
      assert.ok(
        await field.evaluate(
          (el: HTMLTextAreaElement) =>
            el === document.activeElement &&
            el.readOnly &&
            el.selectionStart === 0 &&
            el.selectionEnd === el.value.length,
        ),
      )
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    } else {
      assert.equal(await button.count(), 0)
    }
    await page.unroute('**' + path)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}
