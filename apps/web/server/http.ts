import { defineEventHandler, type H3Event } from 'h3'
import type { ApiRuntime } from './runtime'

declare module 'h3' {
  interface H3EventContext {
    receipts: ApiRuntime
    claimBody?: unknown
  }
}

export function json(payload: unknown, status = 200): Response {
  return Response.json(payload, { status })
}

async function claimBody(event: H3Event): Promise<unknown> {
  const request = event.node.req
  if (Number(request.headers['content-length']) > 8192) throw Error('Body too large')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 8192) throw Error('Body too large')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

export function apiHandler(handle: (event: H3Event) => Response | Promise<Response | void> | void) {
  return defineEventHandler(async (event) => {
    try {
      if (event.method === 'POST') event.context.claimBody = await claimBody(event)
      return await handle(event)
    } catch {
      return json({ error: 'Request could not be completed' }, 503)
    }
  })
}
