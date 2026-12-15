import type { DatabaseSync } from 'node:sqlite'
import type { Ledger } from '../ledger'
import { now, type CoinGecko } from '../market'
import { digest } from '../receipt-values'
import { readDecision, type ScanInput } from './eligibility'
import {
  analyzeEvidence,
  configuredAnalyst,
  rubricVersion,
  type AnalystDecision,
  type AnalystSession,
  type TokenUsage,
} from './rating-analyst'
import {
  discoveryEvidence,
  evidenceTools,
  freezeEvidence,
  type RatingEvidence,
} from './rating-evidence'
import { deterministicRating, fallbackVersion, validatedRating } from './rating-rules'

interface RatingRecord extends AnalystDecision {
  scan: string
  mint: string
  pool: string
  cutoff: number
  evidence: RatingEvidence[]
  rubricVersion: string
  fallbackVersion: string
}
function selectedPool(db: DatabaseSync, scan: string, pool: string): ScanInput {
  const decision = readDecision(db, scan)
  const selected = decision.decisions.find((row) => row.reason === null && row.input.pool === pool)
  if (!selected || selected.input.at !== decision.at) throw Error('Pool not selected')
  return selected.input
}

export function replayRating(db: DatabaseSync, id: string): RatingRecord {
  const row = db.prepare('SELECT decision,pool,body FROM analyst_ratings WHERE id=?').get(id)
  if (!row) throw Error('Unknown rating')
  const record: RatingRecord = JSON.parse(String(row.body))
  if (
    digest(record) !== id ||
    record.scan !== row.decision ||
    record.pool !== row.pool ||
    record.rubricVersion !== rubricVersion ||
    record.fallbackVersion !== fallbackVersion
  )
    throw Error('Rating record mismatch')
  const input = selectedPool(db, record.scan, record.pool)
  if (
    record.mint !== input.mint ||
    !Number.isSafeInteger(record.cutoff) ||
    record.cutoff < input.at ||
    digest(discoveryEvidence(input)) !==
      digest(record.evidence.filter((e) => e.tool === 'eligibility'))
  )
    throw Error('Rating eligibility mismatch')
  for (const { id: evidenceId, ...source } of record.evidence) {
    if (
      digest(source) !== evidenceId ||
      !Number.isSafeInteger(source.at) ||
      source.at < input.at ||
      source.at > record.cutoff
    )
      throw Error('Invalid frozen evidence')
  }
  if (
    record.evidence.length !== evidenceTools.length + 2 ||
    evidenceTools.some((tool) => record.evidence.filter((e) => e.tool === tool).length !== 1) ||
    record.calls.length > 12 ||
    record.calls.some((tool) => !evidenceTools.includes(tool)) ||
    ![0, 1].includes(record.corrections)
  )
    throw Error('Invalid rating trace')
  if (record.path === 'fallback') {
    const replay = deterministicRating(record.evidence)
    if (
      !record.reason ||
      digest(replay) !== digest({ rating: record.rating, contributions: record.contributions })
    )
      throw Error('Fallback replay mismatch')
  } else {
    if (!['claude', 'codex'].includes(record.path) || !record.model || record.reason || record.contributions.length)
      throw Error('Invalid analyst provenance')
    validatedRating(
      record.rating,
      record.evidence.filter((e) => e.tool === 'eligibility' || record.calls.includes(e.tool)),
    )
  }
  return record
}

export async function rateSelectedPool(
  ledger: Ledger,
  scan: string,
  pool: string,
  market: Pick<CoinGecko, 'get'>,
  options: {
    clock?: () => number
    session?: AnalystSession | null
    recordUsage?: (usage: TokenUsage | null) => void
  } = {},
): Promise<string> {
  const existing = (): string | undefined => {
    const row = ledger.db
      .prepare('SELECT id FROM analyst_ratings WHERE decision=? AND pool=?')
      .get(scan, pool)
    return row ? String(row.id) : undefined
  }
  const previous = existing()
  if (previous) {
    replayRating(ledger.db, previous)
    return previous
  }
  const input = selectedPool(ledger.db, scan, pool)
  const requireBeforeTracking = (): void => {
    if (
      ledger.db
        .prepare('SELECT 1 FROM tracking_windows WHERE decision=? AND pool=? AND start IS NOT NULL')
        .get(scan, pool)
    )
      throw Error('Rating window has already started')
  }
  requireBeforeTracking()
  const frozen = await freezeEvidence(input, market, options.clock ?? now)
  const decision = await analyzeEvidence(
    frozen.evidence,
    options.session === undefined ? configuredAnalyst() : options.session,
    options.recordUsage,
  )
  const record: RatingRecord = {
    ...decision,
    scan,
    mint: input.mint,
    pool,
    ...frozen,
    rubricVersion,
    fallbackVersion,
  }
  const id = digest(record)
  return ledger.atomic(() => {
    const saved = existing()
    if (!saved) {
      requireBeforeTracking()
      ledger.db
        .prepare('INSERT INTO analyst_ratings VALUES(?,?,?,?)')
        .run(id, scan, pool, JSON.stringify(record))
    }
    replayRating(ledger.db, saved ?? id)
    return saved ?? id
  })
}
