import { once } from 'node:events'
import { readdirSync } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import { createApp, createRouter, defineEventHandler, toNodeListener } from 'h3'
import type { ApiRuntime } from '../apps/web/server/runtime'
import { now } from '@receipts/engine/market'

async function loadRouter() {
  const router = createRouter()
  const directory = new URL('../apps/web/server/api/', import.meta.url)
  for (const filename of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
    const match = filename.replaceAll('\\', '/').match(/^(.+)\.(get|post)\.ts$/)
    if (!match) continue
    const route = '/api/' + match[1].replace(/\/index$/, '').replace(/\[(\w+)\]/g, ':$1')
    const handler = (await import(new URL(filename.replaceAll('\\', '/'), directory).href)).default
    router[match[2] as 'get' | 'post'](route, handler)
  }
  return router
}

const router = await loadRouter()

export function testListener(runtime: ApiRuntime): RequestListener {
  const app = createApp()
  app.use(
    defineEventHandler((event) => {
      event.context.receipts = runtime
    }),
  )
  app.use(router)
  return toNodeListener(app)
}

export function api(
  ledger: ApiRuntime['ledger'],
  mode: ApiRuntime['mode'],
  overrides: Partial<Omit<ApiRuntime, 'mode' | 'ledger'>> = {},
): { listener: RequestListener; request(path: string, init?: RequestInit): Promise<Response> } {
  const listener = testListener({ ledger, mode, clock: now, publisher: null, ...overrides })
  return {
    listener,
    async request(path: string, init?: RequestInit): Promise<Response> {
      const server = createServer(listener).listen(0, '127.0.0.1')
      try {
        await once(server, 'listening')
        const address = server.address()
        if (!address || typeof address === 'string') throw Error('Missing test port')
        const response = await fetch('http://127.0.0.1:' + address.port + path, init)
        return new Response(await response.arrayBuffer(), response)
      } finally {
        server.closeAllConnections()
        server.close()
      }
    },
  }
}
