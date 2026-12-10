import { defineNitroPlugin } from 'nitropack/runtime'
import { openRuntime } from '../runtime'

export default defineNitroPlugin((nitro) => {
  let runtime: ReturnType<typeof openRuntime> | undefined
  nitro.hooks.hook('request', async (event) => {
    if (!event.path.startsWith('/api/')) return
    runtime ??= openRuntime()
    event.context.receipts = await runtime
  })
  nitro.hooks.hook('close', async () => {
    const active = await runtime
    active?.ledger.db.close()
  })
})
