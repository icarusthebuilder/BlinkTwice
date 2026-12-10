export function normalizeBookmark(): void {
  const legacy = window.location.hash.slice(1)
  if (/^(?:ledger|scorecard|receipt\/[^/?#]+)(?:\?|$)/.test(legacy)) {
    history.replaceState(history.state, '', '#/' + legacy.replace(/^receipt\//, 'receipts/'))
  }
}
