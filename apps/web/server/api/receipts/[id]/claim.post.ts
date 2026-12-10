import { z } from 'zod'
import { validClaim } from '@receipts/engine/claims'
import { now } from '@receipts/engine/market'
import { getRouterParam } from 'h3'
import { apiHandler, json } from '../../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const id = getRouterParam(event, 'id')!
  if (mode !== 'live') return json({ error: 'Claims require a live receipt' }, 409)
  const input = z
    .object({ wallet: z.string().max(44), signature: z.string().max(90) })
    .safeParse(event.context.claimBody)
  if (!input.success || !validClaim(id, input.data.wallet, input.data.signature))
    return json({ error: 'Invalid wallet signature' }, 400)
  try {
    ledger.claim(id, input.data.wallet, now())
    return json({ claimed: true }, 201)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Claim unavailable' }, 409)
  }
})
