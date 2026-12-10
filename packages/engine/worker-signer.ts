import { readFileSync } from 'node:fs'
import { Keypair } from '@solana/web3.js'
import { configuredPublisher } from './live-config'

export function workerSigner(cluster: 'mainnet-beta' | 'devnet'): Keypair {
  const variable = cluster === 'mainnet-beta' ? 'MAINNET_KEYPAIR_PATH' : 'DEVNET_KEYPAIR_PATH'
  const filename = process.env[variable]
  if (!filename) throw Error('Configure ' + variable)
  let signer: Keypair
  try {
    signer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(filename, 'utf8'))))
  } catch {
    throw Error('Configure a readable, valid ' + variable)
  }
  if (cluster === 'mainnet-beta' && !signer.publicKey.equals(configuredPublisher()))
    throw Error('MAINNET_KEYPAIR_PATH must match MAINNET_PUBLISHER_PUBLIC_KEY')
  return signer
}
