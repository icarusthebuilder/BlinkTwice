import test from 'node:test'
import assert from 'node:assert/strict'
import { Ledger } from '@receipts/engine/ledger'
import { seedRatingDemo } from '@receipts/engine/demo/ratings'
import { api } from './nitro-http'

test('demo restarts preserve receipt links, simulated settlements and coverage gaps', async () => {
  async function replay() {
    const ledger = new Ledger(':memory:')
    try {
      const verifier = await seedRatingDemo(ledger)
      const routes = api(ledger, 'demo', { verifier })
      const { items } = await (await routes.request('/api/ratings')).json()
      assert.equal(items.length, 2)
      for (const horizon of [6, 24]) {
        const record = await (
          await routes.request('/api/ratings/track-record?horizon=' + horizon + 'h')
        ).json()
        assert.deepEqual(record.counts, {
          rated: 2,
          pending: Number(horizon === 24),
          unresolved: Number(horizon === 6),
          scored: 1,
        })
        assert.equal(record.paidMicros, horizon === 6 ? 392547 : 128226)
        assert.equal(
          record.misses[0].id,
          items.find((row: { status: string }) => row.status === 'settled').id,
        )
      }
      const ids: string[] = []
      for (const { id, status } of items) {
        ids.push(id)
        const path = '/api/ratings/' + id
        const proof = await (await routes.request(path + '/verify')).json()
        assert.equal(proof.content, true)
        assert.equal(proof.simulated, true)
        assert.equal(proof.onchain, null)
        const detail = await (await routes.request(path)).json()
        assert.equal(detail.mode, 'demo')
        if (status === 'settled') {
          assert.deepEqual(
            detail.payments.map((p: { amountMicros: number }) => p.amountMicros),
            [392547, 128226],
          )
        } else {
          assert.equal(status, 'open')
          assert.equal(detail.horizons[0].settlement.result.outcome, 'unresolved')
          assert.equal(detail.horizons[1].settlement, null)
        }
      }
      return ids
    } finally {
      ledger.db.close()
    }
  }
  assert.deepEqual(await replay(), await replay())
})
