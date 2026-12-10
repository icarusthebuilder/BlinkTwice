export const methodology = {
  version: '2.0',
  start: 'Finalized mainnet commitment block time, in UTC seconds.',
  reference: 'Positive USD price and liquidity reserve of the pinned pool at issuance.',
  candleSeconds: 300,
  reserveIntervalSeconds: 1800,
  remainingFraction: 0.2,
  event:
    'Collapse when a five-minute candle low or scheduled reserve measurement is at or below the remaining fraction of its own pinned USD reference.',
  coverage:
    'Use complete UTC candles and reserve slots every 1800 seconds after commitment, including the horizon endpoint. Any observed breach proves collapse. Survival requires every slot from both sources. A missing pool response is missing coverage.',
  gradeUpperBounds: [0.05, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8],
  grades: ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'D'],
  grade: 'Use the first exclusive upper bound above the 24h probability.',
  benchmark: 'Receipts interpretation of GT Score: clamp(1 - GT Score / 100, min, max).',
  benchmarkMin: 0.02,
  benchmarkMax: 0.98,
  loss: 'Squared error for each probability on the same resolved outcome.',
  stakeMicrosPerHorizon: 1_000_000,
  allocation:
    'Floor positive excess agent loss times the horizon stake to micro-USDC. Divide equally, rounding down. Keep division dust and record positive pools without claimants as unclaimed.',
} as const
