import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { getHeader } from 'h3'
import { readFeedBatch } from '@receipts/engine/v2/feed-events'
import { apiHandler, json } from '../http'

export default apiHandler(async (event) => {
  const header = getHeader(event, 'last-event-id')
  if (header !== undefined && (!/^\d+$/.test(header) || !Number.isSafeInteger(Number(header))))
    return json({ error: 'INVALID_FEED_CURSOR' }, 400)
  let cursor = header === undefined ? null : Number(header)
  const { ledger, mode } = event.context.receipts
  const response = event.node.res
  const controller = new AbortController()
  const { signal } = controller
  response.once('close', () => controller.abort())
  response.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  })
  response.write(': connected\n\n')
  let heartbeatAt = Date.now() + 15000
  try {
    while (!signal.aborted) {
      const events = readFeedBatch(ledger.db, cursor)
      cursor ??= 0
      for (const row of events) {
        const payload = JSON.stringify({ mode, ...JSON.parse(String(row.payload)) })
        if (!response.write(`id: ${row.id}\nevent: ${row.event}\ndata: ${payload}\n\n`))
          await once(response, 'drain', { signal })
        cursor = Number(row.id)
      }
      if (Date.now() >= heartbeatAt) {
        response.write(': heartbeat\n\n')
        heartbeatAt = Date.now() + 15000
      }
      if (events.length < 50) await delay(500, undefined, { signal })
    }
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    response.end()
  }
})
