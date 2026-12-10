import { createPublicKey, verify } from 'node:crypto'
import bs58 from 'bs58'

import { claimBytes } from '@receipts/contracts/claim-message'
export { claimMessage } from '@receipts/contracts/claim-message'

export function validClaim(id: string, wallet: string, signature: string): boolean {
  try {
    const key = bs58.decode(wallet)
    if (key.length !== 32) return false
    const publicKey = createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key]),
      format: 'der',
      type: 'spki',
    })
    return verify(null, claimBytes(id, wallet), publicKey, bs58.decode(signature))
  } catch {
    return false
  }
}
