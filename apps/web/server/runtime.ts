import type { Mode } from '@receipts/engine/domain'
import { Ledger } from '@receipts/engine/ledger'
import { verifyCommitment, type CommitmentVerifier } from '@receipts/engine/commitment-proof'
import {
  configuredPublisher,
  liveConnection,
  resolveLiveLedgerPath,
} from '@receipts/engine/live-config'
import { CoinGecko, now } from '@receipts/engine/market'
import { seedDemo } from '@receipts/engine/demo'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface ApiRuntime {
  clock: () => number
  mode: Mode
  ledger: Ledger
  market?: Pick<CoinGecko, 'discoverFeeds'>
  verifier?: CommitmentVerifier
  publisher: string | null
}

export async function openRuntime(): Promise<ApiRuntime> {
  const mode = process.env.RECEIPTS_MODE || 'demo'
  const key = process.env.COINGECKO_API_KEY
  const market = key ? new CoinGecko(key) : undefined
  if (mode === 'demo') {
    const ledger = new Ledger(':memory:')
    await seedDemo(ledger)
    return {
      clock: now,
      mode,
      ledger,
      market,
      verifier: await seedRatingDemo(ledger),
      publisher: null,
    }
  }
  if (mode !== 'live' || !market) throw Error('Live mode requires CoinGecko configuration')
  const filename = resolveLiveLedgerPath()
  const publisher = configuredPublisher().toBase58()
  const rpc = liveConnection('mainnet-beta')
  mkdirSync(dirname(filename), { recursive: true })
  return {
    clock: now,
    mode,
    ledger: new Ledger(filename),
    market,
    verifier: { verify: (commitment) => verifyCommitment(rpc, publisher, commitment) },
    publisher,
  }
}
