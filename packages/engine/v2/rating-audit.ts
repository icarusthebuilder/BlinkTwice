import type {
  RatingDetail,
  RatingHorizon,
  RatingSummary,
  Verification,
} from '@receipts/contracts/rating-api'
import type { Mode } from '../domain'

type Verdict = 'verified' | 'simulated' | 'inconclusive' | 'failed'
type Commitment = Pick<RatingSummary, 'id' | 'start' | 'signature'>

export function latestCommitted(receipts: Commitment[]): string | undefined {
  return receipts
    .filter(
      (r): r is Commitment & { start: number } => Number.isSafeInteger(r.start) && !!r.signature,
    )
    .sort((a, b) => b.start - a.start || (a.id < b.id ? -1 : Number(a.id > b.id)))[0]?.id
}

function assessProof(mode: Mode, proof: Verification): Verdict {
  if (proof.content === false || proof.onchain === false || proof.status === 'mismatch')
    return 'failed'
  if (proof.content !== true || proof.status !== 'verified') return 'inconclusive'
  if (mode === 'demo' && proof.simulated === true) return 'simulated'
  return mode === 'live' && proof.onchain === true ? 'verified' : 'inconclusive'
}

const utc = (seconds: number): string => new Date(seconds * 1000).toISOString()

function horizonReport({ horizon, settlement }: RatingHorizon, start: number | null, at: number) {
  const due = start === null ? null : start + horizon * 3600
  const status =
    settlement?.result.outcome ??
    (due === null ? 'uncommitted' : at < due ? 'open' : 'awaiting_settlement')
  return { horizon, dueAt: due === null ? null : utc(due), status, settlement }
}

function forecastReport(detail: RatingDetail, at: number) {
  const { rating, evidence } = detail.analyst
  const citations = rating.claims.map((claim) => {
    const source = evidence.find((observation) => observation.id === claim.evidenceId)
    const field = source?.fields.find((f) => f.field === claim.field && f.unit === claim.unit)
    if (!source || !field) throw Error('Rating contains a missing evidence reference.')
    return {
      ...claim,
      observedValue: field.value,
      source: source.source,
      observedAt: utc(source.at),
    }
  })
  return {
    pool: detail.receipt.pool,
    issuanceStatus: detail.status,
    committedAt: detail.start === null ? null : utc(detail.start),
    signature: detail.signature,
    forecast: {
      grade: rating.grade,
      p6h: rating.p6h,
      p24h: rating.p24h,
      summary: rating.summary,
      citations,
    },
    horizons: detail.horizons.map((h) => horizonReport(h, detail.start, at)),
  }
}

interface AuditReport {
  verifier: string
  inspectedAt: string
  mode: Mode
  id: string | null
  verdict: Verdict | 'no_committed_rating'
  verification?: Verification
  rating?: ReturnType<typeof forecastReport>
}

export async function auditRating(
  baseUrl: string,
  requestedId?: string,
  fetcher = fetch,
  clock = Date.now,
): Promise<AuditReport> {
  const base = new URL(baseUrl)
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== '/'
  )
    throw Error('Supply a plain HTTP(S) server origin.')
  async function read<T>(path: string): Promise<T> {
    const response = await fetcher(new URL(path, base), { signal: AbortSignal.timeout(15000) })
    if (!response.ok)
      throw Error(`GET ${path} returned HTTP ${response.status}. Check the server and receipt ID.`)
    return response.json() as Promise<T>
  }
  const at = Math.floor(clock() / 1000)
  const context = { verifier: base.origin, inspectedAt: utc(at) }
  let id = requestedId
  if (id === undefined) {
    const listing = await read<{ mode: Mode; items: Commitment[] }>('/api/ratings')
    id = latestCommitted(listing.items)
    if (!id) return { ...context, mode: listing.mode, id: null, verdict: 'no_committed_rating' }
  }
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Supply the 64-character lowercase receipt hash.')
  const path = '/api/ratings/' + id
  const verification = await read<Verification>(path + '/verify')
  // The detail endpoint replays the same content and cannot serve a damaged receipt.
  if (verification.content === false) {
    const { mode } = await read<{ mode: Mode }>('/api/mode')
    return { ...context, mode, id, verification, verdict: 'failed' }
  }
  const detail = await read<RatingDetail>(path)
  if (detail.id !== id) throw Error('The API returned a different receipt ID.')
  return {
    ...context,
    mode: detail.mode,
    id,
    verification,
    verdict: assessProof(detail.mode, verification),
    rating: forecastReport(detail, at),
  }
}
