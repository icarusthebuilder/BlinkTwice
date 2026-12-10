import type { DatabaseSync } from 'node:sqlite'
import type { Ledger } from '../ledger'
import { mintHistory, readDecision } from './eligibility'
import { resolveWindow, type WindowResult } from './resolution'
import type { Horizon } from '../domain'

function utcSecond(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function reserveTracking(
  ledger: Ledger,
  id: string,
  decision: string,
  pool: string,
  at: number,
): void {
  ledger.atomic(() => insertTrackingReservation(ledger, id, decision, pool, at))
}

export function insertTrackingReservation(
  ledger: Ledger,
  id: string,
  decision: string,
  pool: string,
  at: number,
): void {
  if (!ledger.db.isTransaction) throw Error('Reservation requires an active transaction')
  const scan = readDecision(ledger.db, decision)
  const winner = scan.decisions.find((row) => row.input.pool === pool && row.reason === null)
  if (!winner || !utcSecond(at) || at < scan.at) throw Error('Ineligible tracking reservation')
  const prior = ledger.db.prepare('SELECT decision,pool FROM tracking_windows WHERE id=?').get(id)
  if (prior?.decision === decision && prior.pool === pool) return
  const { mint } = winner.input
  const history = mintHistory(ledger.db, mint)
  if (history.pending || (history.lastStart !== null && at < history.lastStart + 86400))
    throw Error('Mint unavailable')
  if (ledger.db.prepare('SELECT 1 FROM receipts WHERE id=?').get(id))
    throw Error('Existing receipt ID')
  ledger.db
    .prepare('INSERT INTO tracking_windows(id,decision,mint,pool,reserved_at) VALUES(?,?,?,?,?)')
    .run(id, decision, mint, pool, at)
}

export function finalizeTracking(
  ledger: Ledger,
  id: string,
  start: number,
  price: number,
  reserve: number,
): void {
  if (!utcSecond(start) || ![price, reserve].every((n) => Number.isFinite(n) && n > 0))
    throw Error('Invalid tracking reference')
  const result = ledger.db
    .prepare(
      `UPDATE tracking_windows SET start=?,price=?,reserve=? WHERE id=? AND reserved_at<=?
    AND (start IS NULL OR (start=? AND price=? AND reserve=?))`,
    )
    .run(start, price, reserve, id, start, start, price, reserve)
  if (!result.changes) throw Error('Missing or conflicting tracking reservation')
}

export function trackingWindow(
  db: DatabaseSync,
  id: string,
): { start: number; pool: string; mint: string; decision: string; price: number; reserve: number } {
  const row = db.prepare('SELECT * FROM tracking_windows WHERE id=? AND start IS NOT NULL').get(id)
  if (!row) throw Error('Missing finalized tracking window')
  return {
    start: Number(row.start),
    pool: String(row.pool),
    mint: String(row.mint),
    decision: String(row.decision),
    price: Number(row.price),
    reserve: Number(row.reserve),
  }
}

export interface Observation {
  kind: 'low' | 'reserve'
  slot: number
  observedAt: number
  source: string
  value: number | null
  price: number | null
  issue: string | null
}
export function saveObservation(db: DatabaseSync, id: string, sample: Observation): void {
  const { kind, slot, observedAt, source, value, price, issue } = sample
  const result = db
    .prepare('INSERT OR IGNORE INTO pool_observations VALUES(?,?,?,?,?,?,?,?)')
    .run(id, kind, slot, observedAt, source, value, price, issue)
  if (result.changes) return
  const prior = db
    .prepare('SELECT value,price FROM pool_observations WHERE id=? AND kind=? AND slot=?')
    .get(id, kind, slot)!
  if (prior.value !== value || prior.price !== price)
    throw Error('Conflicting ' + kind + ' observation at ' + slot)
}

export function replayTracking(
  db: DatabaseSync,
  id: string,
): {
  id: string
  mint: string
  pool: string
  eligibility: ReturnType<typeof readDecision>
  results: WindowResult[]
} {
  const window = trackingWindow(db, id)
  const eligibility = readDecision(db, window.decision)
  const rows = db.prepare('SELECT * FROM pool_observations WHERE id=? ORDER BY slot').all(id)
  const results = ([6, 24] as Horizon[]).map((horizon) =>
    resolveWindow(
      {
        commitmentTime: window.start,
        referencePriceUsd: window.price,
        referenceReserveUsd: window.reserve,
        candleLows: rows
          .filter((row) => row.kind === 'low')
          .map((row) => ({ opening: Number(row.slot), lowUsd: Number(row.value) })),
        reserveSamples: rows
          .filter((row) => row.kind === 'reserve')
          .map((row) => ({
            dueAt: Number(row.slot),
            observedAt: Number(row.observed_at),
            reserveUsd: row.value === null ? null : Number(row.value),
          })),
      },
      horizon,
    ),
  )
  return { id, mint: window.mint, pool: window.pool, eligibility, results }
}
