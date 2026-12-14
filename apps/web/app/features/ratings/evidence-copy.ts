const decimal = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 })
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 5,
})
export function evidenceCopy({ field, value }: { field: string; value: number }): string {
  const n = decimal.format(value)
  switch (field.replace(/^scan\./, '')) {
    case 'gt_score':
      return 'GeckoTerminal score was ' + n
    case 'reserve_in_usd':
      return 'The pool held ' + dollars.format(value) + ' in liquidity'
    case 'pool_age':
      return 'The pool was ' + n + (value === 1 ? ' hour' : ' hours') + ' old when rated'
    case 'holders.distribution_percentage.top_10':
      return 'The top 10 holders owned ' + n + '% of supply'
    case 'developer_holding_percentage':
      return 'The developer held ' + n + '% of supply'
    case 'mint_authority':
      return value ? 'New tokens could still be minted' : 'Minting was disabled'
    case 'freeze_authority':
      return value ? 'Token accounts could be frozen' : 'Account freezing was disabled'
    case 'holders.count':
      return 'Holder wallets: ' + n
    case 'holders.0.unrealized_pnl_usd':
      return 'Top holder’s unrealized profit or loss: ' + dollars.format(value)
    case 'traders.0.realized_pnl_usd':
      return 'Top trader’s realized profit or loss: ' + dollars.format(value)
    case 'transactions.h1.sells':
      return 'Sells in the previous hour: ' + n
    case 'transactions.h1.buys':
      return 'Buys in the previous hour: ' + n
    case 'holder_count_change':
      return 'Change in holder count: ' + n + '%'
    case 'minimum_complete_candle_low':
      return 'Lowest observed candle price: ' + dollars.format(value)
    case 'largest_sampled_sell':
      return 'Largest observed sale: ' + dollars.format(value)
    default:
      return 'View supporting evidence'
  }
}
