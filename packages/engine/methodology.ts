export const legacyRules = {
  version: '1.0',
  candleSeconds: 300,
  consecutiveCloses: 2,
  remainingFraction: 0.3,
  gtThreshold: 50,
  agentThreshold: 0.5,
  claimSeconds: 600,
  payoutHorizon: 24,
  reserveMicros: 1000000,
  settlementAsset: 'Solana devnet USDC (6 decimals)',
  event:
    'Two consecutive completed five-minute USD closes in the pinned base-token pool at or below 30% of reference.',
  coverage:
    'An observed pair settles positive. A gap capable of concealing a pair settles unresolved.',
  reference: 'Last completed five-minute close at mainnet commitment block time.',
  payout:
    'One signed claim per wallet during the first 600 seconds. Divide reserve only on a matched 24h baseline loss.',
  gradeBands: [0.1, 0.2, 0.3, 0.45, 0.6, 0.8],
  grades: ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'D'],
  forecast: 'Mean observed risk factors x 0.84 + 0.08 for 24h. Multiply by 0.62 for 6h.',
  factors: [
    '1 - min(liquidity USD / 100000, 1)',
    'top ten share / 100',
    'min(developer share / 20, 1)',
    'sell fraction',
    'mint authority active',
    'freeze authority active',
  ],
  shadowVersion: '1.1-shadow',
  shadowFormula: 'Equal blend of v1 and neutral 0.5 for each horizon',
  remainder: 'Integer micro-USDC shares. Remaining dust stays in treasury.',
}
export const rules = {
  ...legacyRules,
  version: '1.1',
  forecast:
    'Heuristic. Clamp each observed factor to [0,1]. Require at least two. Round (0.08 + 0.84 * mean) to three decimals for 24h, then round the 6h estimate from the rounded 24h estimate times 0.62.',
  inputPolicy:
    'Use available snapshots for the exact pinned Solana pool and token endpoints. A zero total trade count omits sell fraction. Grade the rounded 24h estimate using exclusive upper bounds.',
  citationPolicy:
    'Each selected factor references observed snapshot fields. Sell fraction references hourly buys and sells. GT Score is reserved for the benchmark.',
}
