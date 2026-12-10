import type { RunList } from '@receipts/contracts/agent-api'
import { listScanRuns } from '@receipts/engine/v2/scan-run'
import { getRequestURL } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const limit = getRequestURL(event).searchParams.get('limit') ?? '20'
  if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100)
    return json({ error: 'INVALID_LIMIT' }, 400)
  return json({ mode, items: listScanRuns(ledger.db, Number(limit)) } satisfies RunList)
})
