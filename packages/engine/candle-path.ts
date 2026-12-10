export function candlePath(pool: string, end: number): string {
  return (
    '/onchain/networks/solana/pools/' +
    pool +
    '/ohlcv/minute?aggregate=5&currency=usd&token=base&limit=300&before_timestamp=' +
    end
  )
}
