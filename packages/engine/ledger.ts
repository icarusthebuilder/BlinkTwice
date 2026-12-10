import { DatabaseSync } from 'node:sqlite'
import { prepareTrackingSchema } from './v2/storage'
import { digest } from './domain'
import type { Entry, Receipt, Resolution } from './domain'

interface PendingReceipt {
  id: string
  mint: string
  closed: number
  reason: string
  signature: string | null
}

interface RejectedReceipt {
  id: string
  mint: string
  signature: string | null
  blockTime: number | null
  reason: string
}

export function outstandingReserve(db: DatabaseSync): number {
  const row = db
    .prepare('SELECT COALESCE(SUM(reserve),0) AS total FROM receipts WHERE closed=0')
    .get()!
  const migrated = db.prepare("SELECT 1 FROM sqlite_master WHERE name='rating_horizons'").get()
  const horizons = migrated && db.prepare('SELECT SUM(locked) AS total FROM rating_horizons').get()
  return Number(row.total) + Number(horizons?.total ?? 0)
}

export function confirmedPaymentCount(db: DatabaseSync): number {
  const row = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM payments) +
    (SELECT COUNT(*) FROM rating_payments WHERE signature IS NOT NULL) AS n`,
    )
    .get()!
  return Number(row.n)
}

export class Ledger {
  readonly db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,mint TEXT,body TEXT NOT NULL,
        start INTEGER,signature TEXT,reserve INTEGER NOT NULL,closed INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS issuance_notes(id TEXT PRIMARY KEY REFERENCES receipts(id),reason TEXT NOT NULL,block_time INTEGER);
      CREATE TABLE IF NOT EXISTS outcomes(id TEXT REFERENCES receipts(id),horizon INTEGER,body TEXT,PRIMARY KEY(id,horizon));
      CREATE TABLE IF NOT EXISTS claims(id TEXT REFERENCES receipts(id),wallet TEXT,at INTEGER,PRIMARY KEY(id,wallet));
      CREATE TABLE IF NOT EXISTS payments(id TEXT,wallet TEXT,amount INTEGER,signature TEXT,PRIMARY KEY(id,wallet));
      CREATE TABLE IF NOT EXISTS txjobs(job TEXT PRIMARY KEY,wire TEXT,signature TEXT,last_height INTEGER);
      CREATE TABLE IF NOT EXISTS payout_history(job TEXT,signature TEXT,PRIMARY KEY(job,signature));
      CREATE TABLE IF NOT EXISTS payout_notes(id TEXT,wallet TEXT,reason TEXT NOT NULL,PRIMARY KEY(id,wallet));
      CREATE TABLE IF NOT EXISTS skips(mint TEXT PRIMARY KEY,reason TEXT,at INTEGER);
      CREATE TABLE IF NOT EXISTS publications(id TEXT PRIMARY KEY,body TEXT,signature TEXT);
    `)
    prepareTrackingSchema(this.db)
  }
  atomic<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  insert(receipt: Receipt, available: number, paymentCount?: number): string {
    const id = digest(receipt)
    this.atomic(() => {
      if (
        this.db
          .prepare(
            'SELECT 1 FROM receipts WHERE mint=? UNION ALL SELECT 1 FROM tracking_windows WHERE mint=?',
          )
          .get(receipt.mint, receipt.mint)
      )
        throw Error('Mint already rated')
      if (paymentCount !== undefined && confirmedPaymentCount(this.db) !== paymentCount)
        throw Error('Treasury balance requires refresh')
      if (outstandingReserve(this.db) + receipt.reserve > available)
        throw Error('Insufficient unallocated reserve')
      this.db
        .prepare('INSERT INTO receipts(id,mint,body,reserve) VALUES(?,?,?,?)')
        .run(id, receipt.mint, JSON.stringify(receipt), receipt.reserve)
      this.db.prepare('DELETE FROM skips WHERE mint=?').run(receipt.mint)
    })
    return id
  }
  confirm(id: string, start: number, signature: string | null): void {
    this.db
      .prepare('UPDATE receipts SET start=?,signature=? WHERE id=? AND start IS NULL AND closed=0')
      .run(start, signature, id)
  }
  save(id: string, result: Resolution): void {
    this.db
      .prepare('INSERT OR IGNORE INTO outcomes VALUES(?,?,?)')
      .run(id, result.horizon, JSON.stringify(result))
  }
  entry(id: string): Entry | undefined {
    const row = this.db.prepare('SELECT * FROM receipts WHERE id=?').get(id)
    if (!row) return
    return {
      id,
      receipt: JSON.parse(String(row.body)),
      start: row.start as number | null,
      signature: row.signature as string | null,
      results: this.db
        .prepare('SELECT body FROM outcomes WHERE id=? ORDER BY horizon')
        .all(id)
        .map((r) => JSON.parse(String(r.body))),
      claims: Number(this.db.prepare('SELECT COUNT(*) AS n FROM claims WHERE id=?').get(id)?.n),
      payments: this.db
        .prepare('SELECT amount,signature FROM payments WHERE id=?')
        .all(id)
        .map((r) => ({ amount: Number(r.amount), signature: String(r.signature) })),
    }
  }
  entries(): Entry[] {
    return this.db
      .prepare('SELECT id FROM receipts ORDER BY rowid DESC')
      .all()
      .map((r) => this.entry(String(r.id))!)
  }
  awaitingIssuance(id: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM receipts WHERE id=? AND start IS NULL AND closed=0')
      .get(id)
  }

  noteIssuance(id: string, reason: string, time: number | null = null): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO issuance_notes(id,reason,block_time)
      SELECT id,?,? FROM receipts WHERE id=? AND start IS NULL AND closed=0`,
      )
      .run(reason, time, id)
  }

  rejectIssuance(id: string, reason: string, signature: string | null, time: number | null): void {
    this.atomic(() => {
      this.noteIssuance(id, reason, time)
      this.db
        .prepare(
          'UPDATE receipts SET closed=1,signature=? WHERE id=? AND start IS NULL AND closed=0',
        )
        .run(signature, id)
    })
  }

  expireUnsigned(id: string): void {
    this.noteIssuance(id, 'expired_before_signing')
    this.db
      .prepare('UPDATE receipts SET closed=1 WHERE id=? AND start IS NULL AND closed=0')
      .run(id)
  }

  pendingReceipts(): PendingReceipt[] {
    return this.db
      .prepare(
        `SELECT r.id,r.mint,r.closed,
      COALESCE(n.reason,'awaiting_commitment') AS reason,j.signature FROM receipts r
      LEFT JOIN issuance_notes n ON n.id=r.id LEFT JOIN txjobs j ON j.job='anchor/' || r.id
      WHERE r.start IS NULL AND r.closed=0 ORDER BY r.rowid DESC`,
      )
      .all()
      .map((row) => ({
        id: String(row.id),
        mint: String(row.mint),
        closed: Number(row.closed),
        reason: String(row.reason),
        signature: row.signature as string | null,
      }))
  }

  rejectedReceipts(): RejectedReceipt[] {
    return this.db
      .prepare(
        `SELECT r.id,r.mint,r.signature,n.block_time AS blockTime,
      COALESCE(n.reason,'legacy_closed') AS reason FROM receipts r LEFT JOIN issuance_notes n ON n.id=r.id
      WHERE r.start IS NULL AND r.closed=1 ORDER BY r.rowid DESC`,
      )
      .all()
      .map((row) => ({
        id: String(row.id),
        mint: String(row.mint),
        signature: row.signature as string | null,
        blockTime: row.blockTime as number | null,
        reason: String(row.reason),
      }))
  }

  skippedMints(): { mint: string; reason: string; at: number }[] {
    return this.db
      .prepare('SELECT mint,reason,at FROM skips ORDER BY at DESC')
      .all()
      .map((row) => ({ mint: String(row.mint), reason: String(row.reason), at: Number(row.at) }))
  }

  publications(): { id: string; body: unknown; signature: string | null }[] {
    return this.db
      .prepare(
        "SELECT id,body,signature FROM publications WHERE id NOT LIKE 'v2-review/%' ORDER BY id DESC",
      )
      .all()
      .map((row) => ({
        id: String(row.id),
        body: JSON.parse(String(row.body)),
        signature: row.signature as string | null,
      }))
  }

  claim(id: string, wallet: string, at: number): void {
    this.atomic(() => {
      const entry = this.entry(id)
      if (
        !entry?.start ||
        entry.receipt.mode !== 'live' ||
        !entry.signature ||
        this.db.prepare('SELECT closed FROM receipts WHERE id=?').get(id)?.closed !== 0 ||
        !entry.receipt.reserve ||
        at < entry.start ||
        at >= entry.start + entry.receipt.rules.claimSeconds
      )
        throw Error('Claim window closed')
      if (entry.claims >= entry.receipt.reserve) throw Error('All available shares claimed')
      const added = this.db
        .prepare('INSERT OR IGNORE INTO claims VALUES(?,?,?)')
        .run(id, wallet, at)
      if (!added.changes) throw Error('Wallet already claimed')
    })
  }
  skip(mint: string, reason: string): void {
    this.db.prepare('INSERT OR REPLACE INTO skips VALUES(?,?,unixepoch())').run(mint, reason)
  }
}
