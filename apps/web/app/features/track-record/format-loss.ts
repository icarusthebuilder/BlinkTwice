const lossFormatter = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 })

export function formatLoss(value: number | null): string {
  return value === null ? '—' : lossFormatter.format(value)
}
