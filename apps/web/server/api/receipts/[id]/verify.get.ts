import { digest } from '@receipts/engine/domain'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler(async (event) => {
  const { ledger, verifier } = event.context.receipts

  const entry = ledger.entry(getRouterParam(event, 'id')!)
  if (!entry?.start) return json({ error: 'Receipt unavailable' }, 404)
  const content =
    digest(entry.receipt) === entry.id &&
    digest(entry.receipt.evidence) === entry.receipt.evidenceHash
  if (entry.receipt.mode === 'demo') return json({ content, onchain: null })
  if (!entry.signature || !verifier) return json({ content, onchain: null, status: 'unavailable' })
  const proof = await verifier.verify({
    id: entry.id,
    signature: entry.signature,
    referenceTime: entry.receipt.reference[0],
    start: entry.start,
  })
  const onchain = proof.status === 'unavailable' ? null : proof.status === 'verified'
  return json({ content, onchain, ...proof })
})
