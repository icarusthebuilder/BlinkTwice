import type { AcceptedClaim } from '@receipts/contracts/rating-api'
import { z } from 'zod'
import { acceptClaim } from '@receipts/engine/v2/rating-claims'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler((event) => {
  const { ledger, mode, clock } = event.context.receipts

  if (mode !== 'live') return json({ error: 'LIVE_REQUIRED' }, 409)
  const input = z
    .object({ wallet: z.string().max(44), signature: z.string().max(90) })
    .safeParse(event.context.claimBody)
  if (!input.success) return json({ error: 'BAD_SIGNATURE' }, 400)
  const id = getRouterParam(event, 'id')!
  const result = acceptClaim(ledger, id, input.data.wallet, input.data.signature, clock)
  if (result === 'ACCEPTED')
    return json({ rating: id, status: 'active' } satisfies AcceptedClaim, 201)
  const statuses = {
    UNKNOWN_RATING: 404,
    BAD_SIGNATURE: 400,
    CLAIM_WINDOW_CLOSED: 410,
    ALREADY_CLAIMED: 409,
    DAILY_LIMIT: 429,
  } as const
  return json({ error: result }, statuses[result])
})
