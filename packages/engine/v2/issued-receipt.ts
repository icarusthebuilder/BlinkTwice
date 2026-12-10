import { ratingSummary } from './rating-summary'
import { recordRatingEvent } from './feed-events'
import type { Ledger } from '../ledger'
import { confirmedPaymentCount, outstandingReserve } from '../ledger'
import { candlePath } from '../candle-path'
import { candleFields } from '../market-contracts'
import { digest, fieldAt, numberOf } from '../receipt-values'
import type { CoinGecko } from '../market'
import type { IssuanceStore } from '../issuance'
import { methodology } from './methodology'
import { replayRating } from './rating-store'
import { finalizeTracking, insertTrackingReservation } from './tracking'

import type { IssuedReceipt } from '@receipts/contracts/rating-model'
export type { IssuedReceipt } from '@receipts/contracts/rating-model'

type Reference = IssuedReceipt['reference']

export function readReceipt(ledger: Ledger, id: string): IssuedReceipt {
  const row = ledger.db.prepare('SELECT body,rating FROM issued_ratings WHERE id=?').get(id)
  if (!row) throw Error('Unknown receipt')
  const receipt: IssuedReceipt = JSON.parse(String(row.body))
  if (
    digest(receipt) !== id ||
    receipt.rating !== row.rating ||
    receipt.methodologyHash !== digest(methodology)
  )
    throw Error('Receipt integrity mismatch')
  return receipt
}

async function captureReference(
  pool: string,
  market: Pick<CoinGecko, 'get'>,
  clock: () => number,
): Promise<Reference> {
  const began = clock()
  const opening = Math.floor(began / 300) * 300 - 300
  const priceSource = candlePath(pool, began)
  const reserveSource = '/onchain/networks/solana/pools/' + pool
  const observe = async (source: string) => ({ response: await market.get(source), at: clock() })
  const [price, reserve] = await Promise.all([observe(priceSource), observe(reserveSource)])
  const rows = candleFields.parse(fieldAt(price.response, 'attributes')).ohlcv_list
  const closes = new Set(rows.filter((row) => row[0] === opening).map((row) => row[4]))
  const [priceUsd] = closes
  const reserveUsd = numberOf(fieldAt(reserve.response, 'attributes.reserve_in_usd'))
  if (
    closes.size !== 1 ||
    !(priceUsd > 0) ||
    reserveUsd === null ||
    reserveUsd <= 0 ||
    fieldAt(reserve.response, 'attributes.address') !== pool
  )
    throw Error('Invalid issuance reference')
  return {
    opening,
    priceUsd,
    priceSource,
    priceObservedAt: price.at,
    reserveUsd,
    reserveSource,
    reserveObservedAt: reserve.at,
  }
}

export async function prepareReceipt(
  ledger: Ledger,
  rating: string,
  market: Pick<CoinGecko, 'get'>,
  balance: () => Promise<number>,
  clock: () => number,
): Promise<string> {
  const existing = () =>
    ledger.db.prepare('SELECT id FROM issued_ratings WHERE rating=?').get(rating)
  const previous = existing()
  if (previous) return String(previous.id)
  const record = replayRating(ledger.db, rating)
  const reference = await captureReference(record.pool, market, clock)
  const paymentCount = confirmedPaymentCount(ledger.db)
  const available = await balance()
  return ledger.atomic(() => {
    const saved = existing()
    if (saved) return String(saved.id)
    const preparedAt = clock()
    if (
      preparedAt < record.cutoff ||
      preparedAt < Math.max(reference.priceObservedAt, reference.reserveObservedAt) ||
      preparedAt >= reference.opening + 600
    )
      throw Error('Stale issuance reference')
    if (confirmedPaymentCount(ledger.db) !== paymentCount)
      throw Error('Treasury balance requires refresh')
    const stake = methodology.stakeMicrosPerHorizon
    if (!Number.isSafeInteger(available) || outstandingReserve(ledger.db) + 2 * stake > available)
      throw Error('Insufficient unallocated reserve')
    const receipt: IssuedReceipt = {
      version: methodology.version,
      methodologyHash: digest(methodology),
      rating,
      scan: record.scan,
      mint: record.mint,
      pool: record.pool,
      preparedAt,
      reference,
      claimSeconds: 1800,
      dailyClaimLimit: 20,
      stakeMicrosPerHorizon: stake,
    }
    const id = digest(receipt)
    insertTrackingReservation(ledger, id, receipt.scan, receipt.pool, preparedAt)
    ledger.db
      .prepare('INSERT INTO issued_ratings(id,rating,body) VALUES(?,?,?)')
      .run(id, rating, JSON.stringify(receipt))
    for (const horizon of [6, 24])
      ledger.db
        .prepare('INSERT INTO rating_horizons(id,horizon,locked) VALUES(?,?,?)')
        .run(id, horizon, stake)
    return id
  })
}

export function ratingIssuanceStore(ledger: Ledger): IssuanceStore {
  const db = ledger.db
  const pending = (id: string) =>
    !!db.prepare("SELECT 1 FROM issued_ratings WHERE id=? AND status='pending'").get(id)
  const reject = (id: string, reason: string, signature: string | null) => {
    if (!pending(id)) return
    db.prepare("UPDATE issued_ratings SET status='rejected',reason=?,signature=? WHERE id=?").run(
      reason,
      signature,
      id,
    )
    db.prepare('UPDATE rating_horizons SET locked=0 WHERE id=?').run(id)
    db.prepare('DELETE FROM tracking_windows WHERE id=? AND start IS NULL').run(id)
  }
  return {
    awaitingIssuance: pending,
    noteIssuance(id, reason) {
      db.prepare("UPDATE issued_ratings SET reason=? WHERE id=? AND status='pending'").run(
        reason,
        id,
      )
    },
    expireUnsigned(id) {
      reject(id, 'expired_before_signing', null)
    },
    rejectIssuance(id, reason, signature) {
      ledger.atomic(() => reject(id, reason, signature))
    },
    confirm(id, start, signature) {
      ledger.atomic(() => {
        if (!pending(id)) return
        const { reference } = readReceipt(ledger, id)
        finalizeTracking(ledger, id, start, reference.priceUsd, reference.reserveUsd)
        db.prepare(
          "UPDATE issued_ratings SET status='open',start=?,signature=?,reason=NULL WHERE id=?",
        ).run(start, signature, id)
        recordRatingEvent(db, 'rating.created', id, ratingSummary(db, id))
      })
    },
  }
}
