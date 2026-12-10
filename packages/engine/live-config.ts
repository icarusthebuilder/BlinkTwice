import { isAbsolute } from 'node:path'
import { Connection, PublicKey, clusterApiUrl } from '@solana/web3.js'

export function resolveLiveLedgerPath(): string {
  const configuredPath = process.env.RECEIPTS_LEDGER_PATH
  if (!configuredPath || !isAbsolute(configuredPath)) {
    throw Error('RECEIPTS_LEDGER_PATH must be an absolute filename')
  }
  return configuredPath
}

export function issuanceVersion(): '1' | '2' {
  const version = process.env.RECEIPTS_ISSUANCE_VERSION ?? '1'
  if (version !== '1' && version !== '2') throw Error('Choose receipt issuance version 1 or 2')
  return version
}

export function liveConnection(cluster: 'mainnet-beta' | 'devnet'): Connection {
  const endpoint = cluster === 'devnet' ? process.env.DEVNET_RPC_URL : process.env.MAINNET_RPC_URL
  return new Connection(endpoint || clusterApiUrl(cluster), 'finalized')
}

export function configuredPublisher(): PublicKey {
  try {
    return new PublicKey(process.env.MAINNET_PUBLISHER_PUBLIC_KEY ?? '')
  } catch {
    throw Error('Configure a valid MAINNET_PUBLISHER_PUBLIC_KEY')
  }
}
