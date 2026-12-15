import type { Fact, Receipt } from '@receipts/contracts/receipts'

interface ReceiptObservation {
  key: string
  summary: string
  factorId?: string
  modelValue?: number | null
  inputs: Fact[]
}

const factorLabels: Readonly<Record<string, string>> = {
  holder_concentration: 'Share held by the top ten holders',
  developer_holdings: 'Developer holdings',
  liquidity: 'Pool liquidity',
  sell_fraction: 'Hourly trading',
  mint_authority: 'Mint authority',
  freeze_authority: 'Freeze authority',
}

function summarizeFact(fact: Fact): string {
  const { field, label, unit, value } = fact
  const title =
    field === 'holders.distribution_percentage.top_10' ? factorLabels.holder_concentration : label
  if (unit === 'flag' && (field === 'mint_authority' || field === 'freeze_authority')) {
    return (
      factorLabels[field] +
      ' · ' +
      (value === 1 ? 'Active' : value === 0 ? 'Inactive' : 'Unavailable')
    )
  }
  if (value === null) return title + ' · Unavailable'
  if (unit === '%') return title + ' · ' + value + '%'
  if (unit === 'probability')
    return (
      title +
      ' · ' +
      new Intl.NumberFormat('en', { style: 'percent', maximumSignificantDigits: 15 }).format(value)
    )
  return unit ? title + ' · ' + value + ' ' + unit : title
}

function summarizeTrades(inputs: Fact[]): string {
  const buys = inputs.find(
    (fact) => fact.field === 'transactions.h1.buys' && fact.unit === 'trades',
  )
  const sells = inputs.find(
    (fact) => fact.field === 'transactions.h1.sells' && fact.unit === 'trades',
  )
  if (buys?.value == null || sells?.value == null) return 'Hourly trading · Unavailable'
  return (
    'Hourly trading · ' +
    buys.value +
    (buys.value === 1 ? ' buy' : ' buys') +
    ', ' +
    sells.value +
    (sells.value === 1 ? ' sell' : ' sells')
  )
}

export function receiptObservations(receipt: Receipt): ReceiptObservation[] {
  const { facts, explanation, explanationCitations, forecastTrace } = receipt
  if (!explanationCitations) {
    return explanation.map((label) => {
      const fact = facts.find((candidate) => candidate.label === label)
      return { key: label, summary: fact ? summarizeFact(fact) : label, inputs: fact ? [fact] : [] }
    })
  }
  return explanationCitations.map(({ factorId, inputs: citations }) => {
    const inputs = citations.map(
      (citation) =>
        facts.find((fact) => fact.source === citation.source && fact.field === citation.field) ?? {
          ...citation,
          label: citation.field,
          value: null,
          unit: '',
        },
    )
    const factor = forecastTrace?.factors.find((candidate) => candidate.id === factorId)
    let summary = factorLabels[factorId] ?? 'Forecast observation'
    if (factorId === 'sell_fraction') summary = summarizeTrades(inputs)
    else if (inputs.length === 1 && inputs[0].unit) summary = summarizeFact(inputs[0])
    return { key: factorId, summary, factorId, modelValue: factor?.value, inputs }
  })
}
