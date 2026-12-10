import { interruptPreviousRuns } from '@receipts/engine/v2/scan-run'
import { issuanceVersion, resolveLiveLedgerPath } from '@receipts/engine/live-config'
import { Ledger } from '@receipts/engine/ledger'
import { Chains } from '@receipts/engine/chain'
import { CoinGecko, now } from '@receipts/engine/market'
import { publishRatingReview } from '@receipts/engine/v2/review-publications'
import { Worker } from '@receipts/engine/worker'
import { RatingWorker } from '@receipts/engine/v2/lifecycle-worker'
import { TrackingWorker } from '@receipts/engine/v2/tracking-worker'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

if (process.env.RECEIPTS_MODE !== 'live') throw Error('Agent requires RECEIPTS_MODE=live')
const key = process.env.COINGECKO_API_KEY
if (!key) throw Error('Live mode requires COINGECKO_API_KEY')
const liveLedgerPath = resolveLiveLedgerPath()
mkdirSync(dirname(liveLedgerPath), { recursive: true })
const ledger = new Ledger(liveLedgerPath)
const market = new CoinGecko(key)
const chains = new Chains(ledger)
await chains.check()
const version = issuanceVersion()
interruptPreviousRuns(ledger.db)
const ratings = new RatingWorker(ledger, market, chains)
const commitReview = chains.commit.bind(chains)
const worker = new Worker(ledger, market, chains)
const tracking = new TrackingWorker(ledger, market)
function schedule(
  task: () => Promise<void>,
  interval: number,
  failure: string,
): () => Promise<void> {
  let active: Promise<void> | undefined
  function tick(): void {
    if (active) return
    active = task()
      .catch(() => console.error(failure))
      .finally(() => {
        active = undefined
      })
  }
  tick()
  const timer = setInterval(tick, interval)
  return async () => {
    clearInterval(timer)
    await active
  }
}

const stopTracking = schedule(() => tracking.tick(), 1000, 'Pool tracking tick failed')
const stopReview = schedule(
  async () => {
    await ratings.reconcile()
    await publishRatingReview(ledger, 'live', now(), commitReview)
  },
  60000,
  'Rating reconciliation or daily review pending',
)
const stopScan = schedule(
  async () => {
    const jobs = [worker.tick(version === '1')]
    if (version === '2') jobs.push(ratings.scan())
    const results = await Promise.allSettled(jobs)
    if (results.some((result) => result.status === 'rejected')) throw Error('Incomplete scan')
  },
  600000,
  'Scan incomplete. The next scheduled scan will retry.',
)

let stopping = false
async function shutdown(): Promise<void> {
  if (stopping) return
  stopping = true
  await Promise.all([stopTracking(), stopReview(), stopScan()])
  ledger.db.close()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
