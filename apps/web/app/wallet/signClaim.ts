import { claimBytes } from '@receipts/contracts/claim-message'
import bs58 from 'bs58'
import type { SignedClaim } from '@receipts/contracts/rating-api'
export type { SignedClaim } from '@receipts/contracts/rating-api'
interface Wallet {
  connect(): Promise<{ publicKey: { toString(): string } }>
  signMessage(message: Uint8Array): Promise<{ signature: Uint8Array }>
}
export async function signClaim(id: string): Promise<SignedClaim> {
  const wallet = (window as Window & { solana?: Wallet }).solana
  if (!wallet)
    throw new Error('Open this receipt in a Solana wallet browser or connect a wallet extension.')
  try {
    const address = (await wallet.connect()).publicKey.toString()
    if (typeof wallet.signMessage !== 'function')
      throw new Error('This wallet does not support message signing.')
    const signed = await wallet.signMessage(claimBytes(id, address))
    return { wallet: address, signature: bs58.encode(signed.signature) }
  } catch (cause) {
    if (typeof cause === 'object' && cause && 'code' in cause && cause.code === 4001)
      throw new Error('Wallet request cancelled.')
    throw cause
  }
}
