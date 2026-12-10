import type { Ledger } from '../ledger'
import { describeIssue, now, type CoinGecko } from '../market'
import type { Horizon } from '../domain'
import { collectLows, collectReserves } from './collector'

export class TrackingWorker {
  private readonly running = new Set<string>()
  constructor(
    private readonly ledger: Ledger,
    private readonly market: Pick<CoinGecko, 'get'>,
    private readonly clock = now,
  ) {}
  private async run(job: string, work: () => Promise<void>): Promise<void> {
    if (this.running.has(job)) return
    this.running.add(job)
    try {
      await work()
    } catch (error) {
      console.error('Tracking job failed', job, describeIssue(error))
    } finally {
      this.running.delete(job)
    }
  }
  private async syncCandles(id: string, start: number, horizon: Horizon): Promise<void> {
    const attempted = this.clock()
    const end = start + horizon * 3600
    const db = this.ledger.db
    db.prepare(
      `INSERT INTO tracking_candle_sync VALUES(?,?,?,0)
      ON CONFLICT(id,horizon) DO UPDATE SET attempted=excluded.attempted`,
    ).run(id, horizon, attempted)
    await collectLows(this.ledger, id, this.market, this.clock, end)
    const expected = Math.floor(end / 300) - Math.ceil(start / 300)
    const count = db
      .prepare(
        "SELECT COUNT(*) AS n FROM pool_observations WHERE id=? AND kind='low' AND slot>=? AND slot+300<=?",
      )
      .get(id, start, end)
    if (Number(count?.n) === expected)
      db.prepare('UPDATE tracking_candle_sync SET complete=1 WHERE id=? AND horizon=?').run(
        id,
        horizon,
      )
  }
  async tick(): Promise<void> {
    const at = this.clock()
    const db = this.ledger.db
    const reserves = db
      .prepare(
        `SELECT id FROM tracking_windows w WHERE start+1800<=? AND
      (SELECT COUNT(*) FROM pool_observations WHERE id=w.id AND kind='reserve') < MIN(48,(?-start)/1800)`,
      )
      .all(at, at)
    const jobs = reserves.map((row) =>
      this.run('reserve/' + row.id, () =>
        collectReserves(this.ledger, String(row.id), this.market, this.clock),
      ),
    )
    const due = db
      .prepare(
        `SELECT w.id,start,h FROM tracking_windows w CROSS JOIN (SELECT 6 AS h UNION ALL SELECT 24)
      LEFT JOIN tracking_candle_sync s ON s.id=w.id AND s.horizon=h
      WHERE start+h*3600<=? AND (s.id IS NULL OR (s.complete=0 AND s.attempted<=?-600))`,
      )
      .all(at, at)
    for (const row of due)
      jobs.push(
        this.run('candles/' + row.id + '/' + row.h, () =>
          this.syncCandles(String(row.id), Number(row.start), Number(row.h) as Horizon),
        ),
      )
    await Promise.all(jobs)
  }
}
