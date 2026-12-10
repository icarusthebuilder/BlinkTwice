import { ScanRun, maxPoolsPerRun } from './scan-run'
import type { Chains } from '../chain'
import type { Ledger } from '../ledger'
import type { Horizon } from '../domain'
import { now, type CoinGecko } from '../market'
import { readDecision, scanEligibility } from './eligibility'
import { prepareReceipt, readReceipt } from './issued-receipt'
import { settleHorizon } from './horizon-settlement'
import { rateSelectedPool } from './rating-store'
import type { AnalystSession } from './rating-analyst'

export class RatingWorker {
  constructor(
    private readonly ledger: Ledger,
    private readonly market: Pick<CoinGecko, 'get'>,
    private readonly chains: Pick<Chains, 'balance' | 'pay'> & {
      ratingIssuer: Pick<Chains['issuer'], 'advance'>
    },
    private readonly clock = now,
    private readonly session?: AnalystSession | null,
  ) {}

  private async advance(id: string): Promise<void> {
    const receipt = readReceipt(this.ledger, id)
    await this.chains.ratingIssuer.advance(id, receipt.reference.opening, receipt.preparedAt)
  }

  async reconcile(): Promise<void> {
    const db = this.ledger.db
    for (const row of db.prepare("SELECT id FROM issued_ratings WHERE status='pending'").all())
      await this.advance(String(row.id))
    const due = db
      .prepare(
        `SELECT h.id,h.horizon FROM rating_horizons h JOIN issued_ratings r USING(id)
      WHERE r.start+h.horizon*3600<=? AND (h.resolved=0 OR h.locked>0) ORDER BY r.start,h.horizon`,
      )
      .all(this.clock())
    for (const row of due) {
      try {
        await settleHorizon(
          this.ledger,
          String(row.id),
          Number(row.horizon) as Horizon,
          this.chains.pay.bind(this.chains),
        )
      } catch {
        console.error('Rating settlement pending', row.id, row.horizon)
      }
    }
  }

  async scan(): Promise<void> {
    const startedAt = this.clock()
    const run = new ScanRun(this.ledger.db, this.market, startedAt)
    try {
      const scan = await scanEligibility(this.ledger, run.market, startedAt)
      run.attachScan(scan)
      const { decisions, feeds } = readDecision(this.ledger.db, scan)
      const selected = decisions.filter((row) => !row.reason).slice(0, maxPoolsPerRun)
      let partial =
        feeds.some((feed) => feed.issue) || decisions.some(({ input }) => input.infoIssue)
      for (const { input } of selected) {
        const confirmed = await this.issueCandidate(run, scan, input.pool, input.mint)
        if (!confirmed) partial = true
      }
      if (feeds.every((feed) => feed.issue) && !decisions.length)
        run.finish(this.clock(), 'failed', 'discovery_unavailable')
      else run.finish(this.clock(), partial ? 'partial' : 'completed')
    } catch (error) {
      run.finish(this.clock(), 'failed', 'scan_failed')
      throw error
    }
  }

  private async issueCandidate(
    run: ScanRun,
    scan: string,
    pool: string,
    mint: string,
  ): Promise<boolean> {
    run.beginAttempt(pool)
    try {
      const rating = await rateSelectedPool(this.ledger, scan, pool, run.market, {
        clock: this.clock,
        session: this.session,
        recordUsage: (usage) => run.recordUsage(usage),
      })
      run.linkRating(pool, rating)
      const id = await prepareReceipt(
        this.ledger,
        rating,
        run.market,
        () => this.chains.balance(),
        this.clock,
      )
      run.linkReceipt(pool, id)
      await this.advance(id)
      return run.recordIssuance(pool, id)
    } catch (error) {
      const reason =
        error instanceof Error &&
        [
          'Invalid issuance reference',
          'Stale issuance reference',
          'Insufficient unallocated reserve',
          'Mint unavailable',
        ].includes(error.message)
          ? error.message
          : 'Awaiting v2 evidence or commitment'
      this.ledger.skip(mint, reason)
      run.failAttempt(pool, reason.toLowerCase().replaceAll(' ', '_'))
      return false
    }
  }
}
