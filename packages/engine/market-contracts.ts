import { z } from 'zod'
import { numberOf } from './domain'

const numeric = z.union([z.number(), z.string()]).refine((value) => numberOf(value) !== null)
const measurement = numeric.nullish()
const graduation = z.object({ completed: z.boolean().nullish() }).nullish()
const authority = z
  .union([
    z.boolean(),
    z.enum(['yes', 'no', 'true', 'false', '1', '0']),
    z.literal(0),
    z.literal(1),
  ])
  .nullish()

export const discoveryRow = z.object({
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    reserve_in_usd: measurement,
    pool_created_at: z.string().nullable(),
  }),
  relationships: z.object({ base_token: z.object({ data: z.object({ id: z.string() }) }) }),
})

export const poolFields = z.object({
  reserve_in_usd: measurement,
  transactions: z
    .object({ h1: z.object({ buys: measurement, sells: measurement }).nullish() })
    .nullish(),
  launchpad_details: graduation,
})

export const tokenDetails = z.object({ launchpad_details: graduation })

export const tokenInfo = tokenDetails.extend({
  coingecko_coin_id: z.string().min(1).nullable(),
  gt_score: measurement,
  developer_holding_percentage: measurement,
  mint_authority: authority,
  freeze_authority: authority,
  holders: z
    .object({
      count: measurement,
      distribution_percentage: z.object({ top_10: measurement }).nullish(),
    })
    .nullish(),
})

export const topHolders = z.object({
  holders: z.array(z.object({ unrealized_pnl_usd: measurement })),
})
export const topTraders = z.object({
  traders: z.array(z.object({ realized_pnl_usd: measurement })),
})
export const poolTrades = z.array(
  z.object({
    attributes: z.object({
      kind: z.enum(['buy', 'sell']),
      block_timestamp: z.string().datetime({ offset: true }),
      volume_in_usd: measurement,
    }),
  }),
)
export const holdersChart = z.object({
  token_holders_list: z.array(
    z.tuple([z.string().datetime({ offset: true }), z.number().int().nonnegative()]),
  ),
})
export const candleFields = z.object({
  ohlcv_list: z.array(
    z.tuple([
      z.number().int().nonnegative(),
      z.number(),
      z.number(),
      z.number(),
      z.number().nonnegative(),
      z.number(),
    ]),
  ),
})
