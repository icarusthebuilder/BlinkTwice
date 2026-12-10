import { readRatingState } from '../../../rating-state'
import type { Verification } from '@receipts/contracts/rating-api'
import { readReceipt } from '@receipts/engine/v2/issued-receipt'
import { replayRating } from '@receipts/engine/v2/rating-store'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler(async (event) => {
  const { ledger, mode, verifier } = event.context.receipts
  const db = ledger.db
  const id = getRouterParam(event, 'id')!
  const row = readRatingState(db, id)
  if (!row) return json({ error: 'UNKNOWN_RATING' }, 404)
  let receipt
  try {
    receipt = readReceipt(ledger, id)
    replayRating(db, receipt.rating)
  } catch {
    return json({
      content: false,
      onchain: null,
      status: 'content_mismatch',
    } satisfies Verification)
  }
  if (!verifier || !row.signature || row.start === null)
    return json({ content: true, onchain: null, status: row.status } satisfies Verification)
  const proof = await verifier.verify({
    id,
    signature: String(row.signature),
    referenceTime: receipt.reference.opening,
    preparedAt: receipt.preparedAt,
    start: Number(row.start),
  })
  return json({
    content: true,
    onchain: mode === 'demo' || proof.status === 'unavailable' ? null : proof.status === 'verified',
    simulated: mode === 'demo' ? proof.status === 'verified' : undefined,
    ...proof,
  } satisfies Verification)
})
