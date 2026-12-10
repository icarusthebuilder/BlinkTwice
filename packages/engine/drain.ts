import { z } from 'zod'
import type { Snapshot } from './domain'
import { now } from './market'

const pinnedModel = z.object({
  mint: z.string(),
  model: z.object({
    name: z.literal('Alpha Inspector Risk Model'),
    updated_at: z.literal('2026-11-11T06:37:58.900303+00:00'),
  }),
  fraud_probability: z.number().min(0).max(1),
  data_sources: z.object({
    rugcheck: z.literal(true),
    dexscreener: z.literal(true),
    geckoterminal: z.literal(true),
  }),
})
export async function drainIndicator(mint: string): Promise<Snapshot | null> {
  const origin = process.env.ALPHA_INSPECTOR_ORIGIN
  if (!origin) return null
  const path = 'alpha-inspector/inspect/' + mint
  try {
    const response = await fetch(new URL('/inspect/' + mint, origin), {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    const result = pinnedModel.parse(await response.json())
    if (!response.ok || result.mint !== mint) throw Error('Indicator unavailable')
    return {
      path,
      at: now(),
      available: true,
      fields: { model: result.model, fraud_probability: result.fraud_probability },
    }
  } catch {
    return { path, at: now(), available: false, fields: {} }
  }
}
