import { generateKeyPairSync, sign } from 'node:crypto'
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import type { Ledger } from '../ledger'
import { ReceiptIssuer } from '../issuance'
import { verifyCommitment, type CommitmentVerifier } from '../commitment-proof'
import { claimBytes } from '@receipts/contracts/claim-message'
import { acceptClaim } from '../v2/rating-claims'
import { ratingIssuanceStore } from '../v2/issued-receipt'
import { RatingWorker } from '../v2/lifecycle-worker'
import { TrackingWorker } from '../v2/tracking-worker'
import { publishRatingReview } from '../v2/review-publications'
import { MainnetFixture } from './mainnet-fixture'
import { clockMarket, demoStart } from './rating-market'

function claimDemoRating(ledger: Ledger, id: string, clock: () => number): void {
  const keys = generateKeyPairSync('ed25519')
  const wallet = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  const signature = bs58.encode(sign(null, claimBytes(id, wallet), keys.privateKey))
  if (acceptClaim(ledger, id, wallet, signature, clock) !== 'ACCEPTED')
    throw Error('Demo claim failed')
}

export async function seedRatingDemo(ledger: Ledger): Promise<CommitmentVerifier> {
  let at = demoStart
  const clock = () => at
  const publisher = Keypair.generate()
  const rpc = new MainnetFixture(publisher, clock)
  const chains = {
    balance: async () => 100_000_000,
    ratingIssuer: new ReceiptIssuer(ledger, rpc, publisher, clock, ratingIssuanceStore(ledger)),
    pay: async (key: string) => 'simulated-transfer/' + key,
  }
  const market = clockMarket(clock)
  const worker = new RatingWorker(ledger, market, chains, clock, null)
  await worker.scan()
  const issued = ledger.db.prepare("SELECT id FROM issued_ratings WHERE status='open'").get()
  if (!issued) throw Error('Demo rating issuance failed')
  claimDemoRating(ledger, String(issued.id), clock)
  for (const horizon of [6, 24]) {
    at = demoStart + horizon * 3600
    await new TrackingWorker(ledger, market, clock).tick()
    await worker.reconcile()
  }
  at += 300
  const sparseMarket = clockMarket(clock, at, '3'.repeat(32), '4'.repeat(32))
  const sparseWorker = new RatingWorker(ledger, sparseMarket, chains, clock, null)
  await sparseWorker.scan()
  at += 6 * 3600
  await sparseWorker.reconcile()
  const reviewAt = (Math.floor(at / 86400) + 1) * 86400 + 900
  await publishRatingReview(ledger, 'demo', reviewAt, async (hash) => ({
    signature: 'simulated-review/' + hash,
    time: reviewAt,
  }))
  return { verify: (proof) => verifyCommitment(rpc, publisher.publicKey.toBase58(), proof) }
}
