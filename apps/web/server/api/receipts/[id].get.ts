import { settlementSummary } from '@receipts/engine/settlement'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger } = event.context.receipts

  const entry = ledger.entry(getRouterParam(event, 'id')!)
  return entry
    ? json({ ...entry, settlement: settlementSummary(ledger, entry) })
    : json({ error: 'Receipt unavailable' }, 404)
})
