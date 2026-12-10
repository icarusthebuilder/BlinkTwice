import { makeReceipt, resolve, rules } from './domain'
import type { Candle, Snapshot } from './domain'
import { type Ledger } from './ledger'
import { review } from './review'
import { settle } from './settlement'

export async function seedDemo(ledger: Ledger): Promise<void> {
  const start = Date.UTC(2026, 11, 2, 0) / 1000
  for (const [index, name] of ['Orchid / SOL', 'Kite / SOL', 'Copper / SOL'].entries()) {
    const mint = 'fixture-mint-' + index
    if (ledger.db.prepare('SELECT 1 FROM receipts WHERE mint=?').get(mint)) continue
    const pool = 'fixture-pool-' + index
    const at = start + index * 300
    const evidence: Snapshot[] = [
      {
        path: '/fixture/pools/' + pool,
        at,
        available: true,
        fields: { reserve_in_usd: 85000, transactions: { h1: { buys: 240, sells: 50 } } },
      },
      {
        path: '/fixture/tokens/' + mint + '/info',
        at,
        available: true,
        fields: {
          gt_score: index === 1 ? 78 : 40,
          holders: { distribution_percentage: { top_10: 22 } },
          developer_holding_percentage: 2,
          mint_authority: false,
          freeze_authority: false,
        },
      },
    ]
    const receipt = makeReceipt(
      { mint, pool, name, sources: ['synthetic replay'], liquidity: 85000 },
      evidence,
      [at - 300, 1],
      'demo',
      at,
    )
    const id = ledger.insert(receipt, 10000000)
    ledger.confirm(id, at, null)
    ledger.db.prepare('INSERT INTO claims VALUES(?,?,?)').run(id, 'fixture-claimant', at + 10)
    for (const horizon of [6, 24] as const) {
      const candles: Candle[] = Array.from({ length: horizon * 12 }, (_, i) => [
        at + i * 300,
        index === 0 && i >= 80 ? 0.25 : 1,
      ])
      if (index === 2) candles.splice(4, 5)
      ledger.save(id, resolve(receipt, at, horizon, candles, 'synthetic candles'))
    }
    await settle(ledger, ledger.entry(id)!, async () => 'simulated transfer')
  }
  const day = '2026-12-04'
  ledger.db
    .prepare('INSERT OR IGNORE INTO publications VALUES(?,?,NULL)')
    .run('method/' + rules.version, JSON.stringify(rules))
  ledger.db
    .prepare('INSERT OR IGNORE INTO publications VALUES(?,?,NULL)')
    .run('review/' + day, JSON.stringify(review(ledger.entries(), day, 'demo')))
}
