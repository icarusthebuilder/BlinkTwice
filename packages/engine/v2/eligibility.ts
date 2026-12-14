import { storeTokenMetadata } from './token-metadata'
import type { DatabaseSync } from 'node:sqlite'
import { digest, fieldAt, numberOf } from '../receipt-values'
import { describeIssue, type CoinGecko } from '../market'
import type { Ledger } from '../ledger'

const network = '/onchain/networks/solana'
const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export const discoveryPaths = [
  network + '/new_pools',
  '/onchain/pools/megafilter?networks=solana&pool_created_hour_max=72&sort=pool_created_at_desc',
  network + '/dexes/pumpswap/pools',
]

export interface ScanInput {
  at: number
  source: string
  mint: string
  pool: string
  created: number | null
  reserve: number | null
  volume: number | null
  infoSource: string
  gtScore: number | null
  infoIssue: string | null
  pending: boolean
  lastStart: number | null
}

export function mintHistory(
  db: DatabaseSync,
  mint: string,
): Pick<ScanInput, 'pending' | 'lastStart'> {
  const row = db
    .prepare(
      `SELECT MAX(start) AS lastStart, MAX(start IS NULL) AS pending FROM
    (SELECT start FROM receipts WHERE mint=? AND (start IS NOT NULL OR closed=0)
     UNION ALL SELECT start FROM tracking_windows WHERE mint=?)`,
    )
    .get(mint, mint)!
  return {
    pending: Boolean(row.pending),
    lastStart: row.lastStart === null ? null : Number(row.lastStart),
  }
}

function poolReason(input: ScanInput): string | null {
  if (input.created === null) return 'missing_pool_age'
  const age = input.at - input.created
  if (age < 3600 || age > 72 * 3600) return 'pool_age_out_of_range'
  if (input.reserve === null || input.reserve < 10000) return 'insufficient_reserve'
  if (input.volume === null || input.volume < 5000) return 'insufficient_hour_volume'
  if (input.pending) return 'issuance_pending'
  if (input.lastStart !== null && input.at < input.lastStart + 86400) return 'mint_cooldown'
  return null
}

export function rankCandidates(inputs: ScanInput[]): { input: ScanInput; reason: string | null }[] {
  const ranked = [...inputs].sort(
    (a, b) =>
      (b.reserve ?? 0) - (a.reserve ?? 0) || (a.pool < b.pool ? -1 : a.pool > b.pool ? 1 : 0),
  )
  const selected = new Set<string>()
  return ranked.map((input) => {
    let reason = poolReason(input)
    if (
      !reason &&
      (input.infoIssue || input.gtScore === null || input.gtScore < 0 || input.gtScore > 100)
    )
      reason = input.infoIssue ?? 'invalid_gt_score'
    if (!reason && selected.has(input.mint)) reason = 'another_pool_selected'
    if (!reason) selected.add(input.mint)
    return { input, reason }
  })
}

function discoveryInput(
  db: DatabaseSync,
  row: unknown,
  source: string,
  at: number,
): ScanInput | null {
  const base = fieldAt(row, 'relationships.base_token.data.id')
  const pool = fieldAt(row, 'attributes.address')
  if (
    typeof base !== 'string' ||
    !base.startsWith('solana_') ||
    !address.test(base.slice(7)) ||
    typeof pool !== 'string' ||
    !address.test(pool)
  ) {
    return null
  }
  const mint = base.slice(7)
  const created = Date.parse(String(fieldAt(row, 'attributes.pool_created_at'))) / 1000
  return {
    at,
    source,
    pool,
    mint,
    created: Number.isFinite(created) ? created : null,
    reserve: numberOf(fieldAt(row, 'attributes.reserve_in_usd')),
    volume: numberOf(fieldAt(row, 'attributes.volume_usd.h1')),
    infoSource: network + '/tokens/' + mint + '/info',
    gtScore: null,
    infoIssue: null,
    ...mintHistory(db, mint),
  }
}

type Baseline = Pick<ScanInput, 'gtScore' | 'infoIssue'>
async function fetchBaseline(db: DatabaseSync, market: Pick<CoinGecko, 'get'>, input: ScanInput): Promise<Baseline> {
  try {
    const info = await market.get(input.infoSource)
    storeTokenMetadata(db, input.mint, info)
    return { gtScore: numberOf(fieldAt(info, 'attributes.gt_score')), infoIssue: null }
  } catch (error) {
    return { gtScore: null, infoIssue: describeIssue(error) }
  }
}

export async function scanEligibility(
  ledger: Ledger,
  market: Pick<CoinGecko, 'get'>,
  at: number,
): Promise<string> {
  const inputs: ScanInput[] = []
  const feeds: { source: string; issue: string | null }[] = []
  const infoCache = new Map<string, Baseline>()
  for (const source of discoveryPaths) {
    try {
      const rows = await market.get(source)
      if (!Array.isArray(rows)) throw Error('Invalid discovery feed')
      let malformed = false
      for (const row of rows) {
        const input = discoveryInput(ledger.db, row, source, at)
        if (!input) {
          malformed = true
          continue
        }
        if (!poolReason(input)) {
          const baseline =
            infoCache.get(input.mint) ?? (await fetchBaseline(ledger.db, market, input))
          infoCache.set(input.mint, baseline)
          Object.assign(input, baseline)
        }
        inputs.push(input)
      }
      feeds.push({ source, issue: malformed ? 'malformed_row' : null })
    } catch (error) {
      feeds.push({ source, issue: describeIssue(error) })
    }
  }
  const body = { at, feeds, decisions: rankCandidates(inputs) }
  const id = digest(body)
  ledger.db
    .prepare('INSERT OR IGNORE INTO eligibility_decisions VALUES(?,?)')
    .run(id, JSON.stringify(body))
  return id
}

export function readDecision(
  db: DatabaseSync,
  id: string,
): { at: number; feeds: { source: string; issue: string | null }[]; decisions: ReturnType<typeof rankCandidates> } {
  const row = db.prepare('SELECT body FROM eligibility_decisions WHERE id=?').get(id)
  if (!row) throw Error('Unknown eligibility scan')
  const scan = JSON.parse(String(row.body))
  if (
    digest(scan) !== id ||
    digest(
      rankCandidates(scan.decisions.map((decision: { input: ScanInput }) => decision.input)),
    ) !== digest(scan.decisions)
  )
    throw Error('Eligibility replay mismatch')
  return scan
}
