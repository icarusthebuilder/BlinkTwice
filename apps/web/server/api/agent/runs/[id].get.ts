import type { RunDetail } from '@receipts/contracts/agent-api'
import { scanRunDetail } from '@receipts/engine/v2/scan-run'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const id = getRouterParam(event, 'id')!
  const run =
    /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
      ? scanRunDetail(ledger.db, Number(id))
      : null
  return run ? json({ mode, run } satisfies RunDetail) : json({ error: 'RUN_NOT_FOUND' }, 404)
})
