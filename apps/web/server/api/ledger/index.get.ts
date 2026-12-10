import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode, publisher } = event.context.receipts

  const entries = ledger
    .entries()
    .filter((entry) => entry.start !== null)
    .map((entry) => ({
      id: entry.id,
      name: entry.receipt.name,
      mint: entry.receipt.mint,
      grade: entry.receipt.grade,
      estimates: entry.receipt.estimates,
      start: entry.start,
      version: entry.receipt.rules.version,
      results: entry.results.map(({ candles, resolutionTrace, ...summary }) => summary),
    }))
  return json({
    mode,
    entries,
    pending: ledger.pendingReceipts(),
    rejected: ledger.rejectedReceipts(),
    skips: ledger.skippedMints(),
    publications: ledger.publications(),
    publisher,
  })
})
