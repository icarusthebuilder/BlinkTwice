import type { DatabaseSync } from 'node:sqlite'
import type { CoinGecko } from '../market'
import type { TokenUsage } from './rating-analyst'
import { readDecision } from './eligibility'

import type { ScanRunDetail, ScanRunSummary, ScanDecision } from '@receipts/contracts/agent-api'

export const maxPoolsPerRun = 3

export function interruptPreviousRuns(db: DatabaseSync): void {
  db.prepare(
    "UPDATE agent_runs SET status='interrupted',error='worker_restarted' WHERE status='running'",
  ).run()
}

export class ScanRun {
  readonly id: number
  readonly market: Pick<CoinGecko, 'get'>

  constructor(
    private readonly db: DatabaseSync,
    market: Pick<CoinGecko, 'get'>,
    startedAt: number,
  ) {
    this.id = Number(
      db.prepare("INSERT INTO agent_runs(startedAt,status) VALUES(?,'running')").run(startedAt)
        .lastInsertRowid,
    )
    const count = db.prepare('UPDATE agent_runs SET marketCalls=marketCalls+1 WHERE id=?')
    this.market = {
      get: (path) => {
        count.run(this.id)
        return market.get(path)
      },
    }
  }

  attachScan(scan: string): void {
    this.db.prepare('UPDATE agent_runs SET scan=? WHERE id=?').run(scan, this.id)
  }

  recordUsage(usage: TokenUsage | null): void {
    if (!usage) {
      this.db.prepare('UPDATE agent_runs SET missingUsage=1 WHERE id=?').run(this.id)
      return
    }
    this.db
      .prepare(
        'UPDATE agent_runs SET inputTokens=coalesce(inputTokens,0)+?,outputTokens=coalesce(outputTokens,0)+? WHERE id=?',
      )
      .run(usage.input, usage.output, this.id)
  }

  beginAttempt(pool: string): void {
    this.db
      .prepare("INSERT INTO agent_attempts(run,pool,outcome) VALUES(?,?,'attempting')")
      .run(this.id, pool)
  }

  linkRating(pool: string, rating: string): void {
    this.db
      .prepare('UPDATE agent_attempts SET rating=? WHERE run=? AND pool=?')
      .run(rating, this.id, pool)
  }

  linkReceipt(pool: string, receipt: string): void {
    this.db
      .prepare("UPDATE agent_attempts SET receipt=?,outcome='pending' WHERE run=? AND pool=?")
      .run(receipt, this.id, pool)
  }

  recordIssuance(pool: string, receipt: string): boolean {
    const row = this.db.prepare('SELECT status,reason FROM issued_ratings WHERE id=?').get(receipt)!
    const outcome = row.status === 'open' || row.status === 'settled' ? 'confirmed' : row.status
    this.db
      .prepare('UPDATE agent_attempts SET outcome=?,reason=? WHERE run=? AND pool=?')
      .run(outcome, row.reason, this.id, pool)
    return outcome === 'confirmed'
  }

  failAttempt(pool: string, reason: string): void {
    this.db
      .prepare(
        "UPDATE agent_attempts SET outcome=CASE WHEN receipt IS NULL THEN 'failed' ELSE 'pending' END,reason=? WHERE run=? AND pool=?",
      )
      .run(reason, this.id, pool)
  }

  finish(
    at: number,
    status: 'completed' | 'partial' | 'failed',
    error: string | null = null,
  ): void {
    this.db
      .prepare('UPDATE agent_runs SET status=?,finishedAt=?,error=? WHERE id=?')
      .run(status, at, error, this.id)
  }
}

const summaryQuery = `SELECT r.id,r.startedAt,r.finishedAt,r.status,r.scan,r.error,r.marketCalls,
  CASE WHEN r.missingUsage=0 THEN r.inputTokens END AS inputTokens,
  CASE WHEN r.missingUsage=0 THEN r.outputTokens END AS outputTokens,
  json_array_length(d.body,'$.decisions') AS candidates,
  CASE WHEN d.id IS NOT NULL THEN (SELECT count(*) FROM json_each(d.body,'$.decisions')
    WHERE json_extract(value,'$.reason') IS NULL) END AS eligible,
  (SELECT count(rating) FROM agent_attempts WHERE run=r.id) AS rated,
  (SELECT count(*) FROM agent_attempts WHERE run=r.id AND outcome='confirmed') AS confirmed
  FROM agent_runs r LEFT JOIN eligibility_decisions d ON r.scan=d.id`

export function listScanRuns(db: DatabaseSync, limit: number): ScanRunSummary[] {
  return db
    .prepare(summaryQuery + ' ORDER BY r.id DESC LIMIT ?')
    .all(limit) as unknown as ScanRunSummary[]
}

export function scanRunDetail(db: DatabaseSync, id: number): ScanRunDetail | null {
  const summary = db.prepare(summaryQuery + ' WHERE r.id=?').get(id) as unknown as
    ScanRunSummary | undefined
  if (!summary) return null
  const scan = summary.scan ? readDecision(db, String(summary.scan)) : null
  const attempts = db
    .prepare(
      `SELECT a.pool,a.rating,a.receipt,a.outcome,a.reason,
      json_extract(r.body,'$.path') AS analystMode,json_extract(r.body,'$.reason') AS fallbackReason
      FROM agent_attempts a LEFT JOIN analyst_ratings r ON r.id=a.rating WHERE a.run=?`,
    )
    .all(id) as unknown as Omit<ScanDecision, 'mint' | 'source'>[]
  const byPool = new Map(attempts.map((attempt) => [attempt.pool, attempt]))
  let eligible = 0
  const decisions =
    scan?.decisions.map<ScanDecision>(({ input, reason }) => {
      const candidate = { mint: input.mint, pool: input.pool, source: input.source }
      if (reason) return { ...candidate, outcome: 'filtered', reason }
      if (++eligible > maxPoolsPerRun)
        return { ...candidate, outcome: 'deferred', reason: 'scan_limit' }
      return {
        ...candidate,
        ...(byPool.get(input.pool) ?? { outcome: 'not_attempted', reason: null }),
      }
    }) ?? []
  return { ...summary, feeds: scan?.feeds ?? [], decisions }
}
