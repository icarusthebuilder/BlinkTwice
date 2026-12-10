export function claimMessage(id: string, wallet: string): string {
  return ['Receipts v1 | Devnet USDC claim', 'Receipt ' + id, 'Wallet ' + wallet].join('\n')
}
export function claimBytes(id: string, wallet: string): Uint8Array {
  return new TextEncoder().encode(claimMessage(id, wallet))
}
