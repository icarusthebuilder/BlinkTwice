import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { Ledger } from '@receipts/engine/ledger'
import { collectLows, collectReserves } from '@receipts/engine/v2/collector'
import { discoveryPaths, scanEligibility } from '@receipts/engine/v2/eligibility'
import { finalizeTracking, replayTracking, reserveTracking } from '@receipts/engine/v2/tracking'

async function replayFixture(): Promise<ReturnType<typeof replayTracking>> {
  const day = z
    .object({
      start: z.number().int(),
      pool: z.string(),
      mint: z.string(),
      ageSeconds: z.number(),
      referencePriceUsd: z.number().positive(),
      referenceReserveUsd: z.number().positive(),
      hourVolumeUsd: z.number(),
      gtScore: z.number(),
      candleLows: z.array(z.number().nonnegative()).length(288),
      reserveSlots: z.array(z.number().nonnegative()).length(48),
    })
    .parse(
      JSON.parse(readFileSync(new URL('./fixtures/v2-tracking-day.json', import.meta.url), 'utf8')),
    )
  const ledger = new Ledger(':memory:')
  let clock = day.start
  const market = {
    async get(path: string): Promise<unknown> {
      if (path === discoveryPaths[0])
        return [
          {
            attributes: {
              address: day.pool,
              pool_created_at: new Date((day.start - day.ageSeconds) * 1000).toISOString(),
              reserve_in_usd: day.referenceReserveUsd,
              volume_usd: { h1: day.hourVolumeUsd },
            },
            relationships: { base_token: { data: { id: 'solana_' + day.mint } } },
          },
        ]
      if (discoveryPaths.includes(path)) return []
      if (path.endsWith('/info')) return { attributes: { gt_score: day.gtScore } }
      if (path.includes('/ohlcv/'))
        return {
          attributes: {
            ohlcv_list: day.candleLows.map((low: number, i: number) => [
              day.start + i * 300,
              2,
              2,
              low,
              2,
              1,
            ]),
          },
        }
      if (path.endsWith('/' + day.pool))
        return {
          attributes: {
            address: day.pool,
            reserve_in_usd: day.reserveSlots[(clock - day.start) / 1800 - 1],
            base_token_price_usd: 2,
          },
        }
      throw Error('Unknown fixture request')
    },
  }
  try {
    const id = 'synthetic-day'
    const scan = await scanEligibility(ledger, market, clock)
    reserveTracking(ledger, id, scan, day.pool, clock)
    finalizeTracking(ledger, id, clock, day.referencePriceUsd, day.referenceReserveUsd)
    for (let slot = 1; slot <= 48; slot++) {
      clock = day.start + 1800 * slot
      await collectReserves(ledger, id, market, () => clock)
    }
    await collectLows(ledger, id, market, () => clock)
    return replayTracking(ledger.db, id)
  } finally {
    ledger.db.close()
  }
}

const [file, id] = process.argv.slice(2)
if (!file || file === '--fixture')
  console.info(JSON.stringify({ source: 'Synthetic fixture', ...(await replayFixture()) }, null, 2))
else if (file && id) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    console.info(JSON.stringify(replayTracking(db, id), null, 2))
  } finally {
    db.close()
  }
} else throw Error('Usage: npm run replay:tracking -- --fixture | <ledger.sqlite> <tracking-id>')
