const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 10,
})
export const priceUsd = (value: number): string => usd.format(value)
