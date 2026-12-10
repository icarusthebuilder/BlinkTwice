import { publishDailyReviews, publishMethod } from './publications'
import { settle } from './settlement'
import { CandleConflict } from './resolution'
import { fieldAt, makeReceipt, resolve } from './domain'
import type { Entry, Pool, Receipt } from './domain'
import { confirmedPaymentCount, type Ledger } from './ledger'
import type { Chains } from './chain'
import { CoinGecko, now } from './market'
import { explain } from './analyst'
import { drainIndicator } from './drain'

export class Worker {
  constructor(
    readonly ledger: Ledger,
    readonly market: Pick<CoinGecko, 'discover' | 'evidence' | 'candles'>,
    readonly chains: Pick<Chains, 'commit' | 'balance' | 'pay'> & {
      issuer: Pick<Chains['issuer'], 'advance'>
    },
  ) {}
  async draft(pool: Pool): Promise<Receipt> {
    const evidence = await this.market.evidence(pool)
    const info = evidence.find((s) => s.path.endsWith('/info'))
    if (!info?.available) throw Error('Token metadata unavailable')
    if (info.fields.coingecko_coin_id) throw Error('Already listed on CoinGecko')
    const graduated = evidence.some(
      (snapshot) =>
        snapshot.available &&
        [`/pools/${pool.pool}`, `/tokens/${pool.mint}`, `/tokens/${pool.mint}/info`].some(
          (suffix) => snapshot.path.endsWith(suffix),
        ) &&
        fieldAt(snapshot.fields, 'launchpad_details.completed') === true,
    )
    const drain = await drainIndicator(pool.mint)
    if (drain) evidence.push(drain)
    const issued = now()
    const { source, candles } = await this.market.candles(pool.pool, issued)
    const reference = candles.findLast(
      (c) => c[0] === Math.floor(issued / 300) * 300 - 300 && c[1] > 0,
    )
    if (!reference) throw Error('Missing latest completed reference candle')
    evidence.push({ path: source, at: now(), fields: { reference }, available: true })
    const candidate = graduated
      ? { ...pool, sources: [...new Set([...pool.sources, 'launchpad graduation'])] }
      : pool
    const receipt = makeReceipt(candidate, evidence, reference, 'live', issued)
    return { ...receipt, ...(await explain(receipt)) }
  }
  async advance(entry: Entry): Promise<void> {
    if (!entry.start) {
      await this.chains.issuer.advance(entry.id, entry.receipt.reference[0])
      return
    }
    for (const horizon of [6, 24] as const) {
      const end = entry.start + horizon * 3600
      if (now() < end + 60 || entry.results.some((r) => r.horizon === horizon)) continue
      let observations: Awaited<ReturnType<CoinGecko['candles']>>
      try {
        observations = await this.market.candles(entry.receipt.pool, end)
      } catch {
        this.ledger.skip(
          entry.receipt.mint,
          horizon + 'h resolution pending: candle provider unavailable',
        )
        continue
      }
      const { candles, source } = observations
      try {
        this.ledger.save(entry.id, resolve(entry.receipt, entry.start, horizon, candles, source))
      } catch (error) {
        if (!(error instanceof CandleConflict)) throw error
        this.ledger.skip(entry.receipt.mint, horizon + 'h resolution pending: ' + error.message)
      }
    }
    const updated = this.ledger.entry(entry.id)!
    if (updated.results.length === 2)
      await settle(this.ledger, updated, this.chains.pay.bind(this.chains))
  }
  async tick(discover = true): Promise<void> {
    for (const row of this.ledger.db.prepare('SELECT id FROM receipts WHERE closed=0').all()) {
      const entry = this.ledger.entry(String(row.id))!
      try {
        await this.advance(entry)
      } catch {
        this.ledger.skip(entry.receipt.mint, 'Pending provider or chain reconciliation')
      }
    }
    const commit = this.chains.commit.bind(this.chains)
    await publishMethod(this.ledger, commit)
    const day = new Date().toISOString().slice(0, 10)
    await publishDailyReviews(this.ledger, day, commit)
    if (!discover) return
    let issued = 0
    for (const pool of await this.market.discover()) {
      if (this.ledger.db.prepare('SELECT 1 FROM receipts WHERE mint=?').get(pool.mint)) continue
      if (issued >= 3) {
        this.ledger.skip(pool.mint, 'Scan issuance budget reached')
        continue
      }
      try {
        const receipt = await this.draft(pool)
        const paymentCount = receipt.reserve ? confirmedPaymentCount(this.ledger.db) : undefined
        const id = this.ledger.insert(
          receipt,
          receipt.reserve ? await this.chains.balance() : Number.MAX_SAFE_INTEGER,
          paymentCount,
        )
        issued++
        await this.advance(this.ledger.entry(id)!)
      } catch (error) {
        const reason =
          error instanceof Error &&
          [
            'Token metadata unavailable',
            'Already listed on CoinGecko',
            'Insufficient observed risk factors',
            'Insufficient unallocated reserve',
            'Missing latest completed reference candle',
          ].includes(error.message)
            ? error.message
            : 'Awaiting upstream evidence or confirmation'
        this.ledger.skip(pool.mint, reason)
      }
    }
  }
}
