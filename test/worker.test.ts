import test from 'node:test'
import assert from 'node:assert/strict'
import { candlePath } from '@receipts/engine/candle-path'
import { Worker } from '@receipts/engine/worker'
import { Ledger } from '@receipts/engine/ledger'
import { now } from '@receipts/engine/market'
import type { Snapshot, Candle } from '@receipts/engine/domain'

test('worker publishes methodology before issuing, then resolves a pinned pool once per horizon', async () => {
  const ledger = new Ledger(':memory:')
  const block = Math.floor(now() / 300) * 300
  const pool = {
    mint: 'mint',
    pool: 'original',
    liquidity: 50000,
    name: 'Fixture',
    sources: ['new pools'],
  }
  const snapshots: Snapshot[] = [
    {
      path: '/onchain/networks/solana/pools/original',
      at: block,
      available: true,
      fields: { reserve_in_usd: 50000, transactions: { h1: { buys: 10, sells: 4 } } },
    },
    {
      path: '/onchain/networks/solana/tokens/mint/info',
      at: block,
      available: true,
      fields: { gt_score: 45, mint_authority: 'no', launchpad_details: { completed: true } },
    },
  ]
  const pins: string[] = []
  const commitments: string[] = []
  const worker = new Worker(
    ledger,
    {
      discover: async () => [pool],
      evidence: async () => structuredClone(snapshots),
      candles: async (address, end) => {
        pins.push(address)
        const complete = Math.floor(end / 300) * 300
        return {
          source: candlePath(address, end),
          candles: Array.from({ length: 300 }, (_, i) => [complete - (300 - i) * 300, 1] as Candle),
        }
      },
    },
    {
      commit: async (id) => {
        commitments.push(id)
        return { signature: 'fixture-' + id, time: block + 1 }
      },
      issuer: {
        advance: async (id) => {
          commitments.push(id)
          ledger.confirm(id, block + 1, 'fixture-' + id)
        },
      },
      balance: async () => 10000000,
      pay: async () => {
        throw Error('No transfer expected')
      },
    },
  )
  await worker.tick()
  const [entry] = ledger.entries()
  assert.equal(commitments.length, 3)
  assert.equal(commitments.at(-1), entry.id)
  assert.ok(entry.receipt.sources.includes('launchpad graduation'))
  assert.equal(entry.results.length, 0)
  ledger.db.prepare('UPDATE receipts SET start=? WHERE id=?').run(block - 90000, entry.id)
  await worker.tick()
  await worker.tick()
  assert.deepEqual(
    ledger.entry(entry.id)?.results.map((r) => r.outcome),
    ['survived', 'survived'],
  )
  assert.equal(ledger.entries().length, 1)
  assert.deepEqual(pins, ['original', 'original', 'original'])
})
