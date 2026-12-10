import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Keypair } from '@solana/web3.js'
import { DevnetFixture } from './devnet-fixture'
import { Ledger } from '@receipts/engine/ledger'
import { payDevnetClaim } from '@receipts/engine/payout'
import { settlementSummary, settle } from '@receipts/engine/settlement'
import type { Entry, Resolution } from '@receipts/engine/domain'

const fixture: Entry = JSON.parse(
  readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
)

function issued(ledger: Ledger, wallets: string[], match: Resolution['match'] = 'loss'): string {
  const receipt = { ...fixture.receipt, mode: 'live' as const, reserve: 1000000 }
  const id = ledger.insert(receipt, receipt.reserve)
  ledger.confirm(id, receipt.issued, 'fixture commitment')
  for (const wallet of wallets) ledger.claim(id, wallet, receipt.issued)
  for (const horizon of [6, 24] as const) {
    ledger.save(id, {
      horizon,
      match: horizon === 6 ? 'loss' : match,
      outcome: match === 'unmatched' ? 'unresolved' : 'collapse',
      candles: [],
      source: 'fixture',
      brier: null,
    })
  }
  return id
}
test('signed payout survives restarts before broadcast, before finality and before the SQLite payment write', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'receipts-settle-'))
  const path = join(dir, 'ledger.sqlite')
  let ledger = new Ledger(path)
  function restart(): void {
    ledger.db.close()
    ledger = new Ledger(path)
  }
  try {
    const rpc = new DevnetFixture()
    const wallet = Keypair.generate().publicKey.toBase58()
    const treasury = Keypair.generate()
    const id = issued(ledger, [wallet])
    const pay = (receiptId: string, address: string, amount: number) =>
      payDevnetClaim(ledger, rpc, treasury, receiptId, address, amount)
    rpc.accept = false
    await settle(ledger, ledger.entry(id)!, pay)
    const signed = ledger.db.prepare('SELECT wire FROM txjobs').get()!
    restart()
    rpc.accept = true
    await settle(ledger, ledger.entry(id)!, pay)
    restart()
    await settle(ledger, ledger.entry(id)!, pay)
    assert.deepEqual(rpc.submissions, [signed.wire, signed.wire])
    const signature = rpc.finalize(String(signed.wire))
    assert.equal(await pay(id, wallet, 1000000), signature)
    restart()
    assert.equal(ledger.entry(id)!.payments.length, 0)
    await settle(ledger, ledger.entry(id)!, pay)
    await settle(ledger, ledger.entry(id)!, pay)
    assert.deepEqual(ledger.entry(id)!.payments, [{ amount: 1000000, signature }])
    assert.equal(settlementSummary(ledger, ledger.entry(id)!).status, 'paid')
    assert.equal(rpc.submissions.length, 2)
  } finally {
    ledger.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('expired attempts retain signatures and marker recovery verifies the transfer amount', async () => {
  const ledger = new Ledger(':memory:')
  const treasury = Keypair.generate()
  const wallet = Keypair.generate().publicKey.toBase58()
  const id = issued(ledger, [wallet])
  const rpc = new DevnetFixture()
  const pay = () => payDevnetClaim(ledger, rpc, treasury, id, wallet, 1000000)
  await assert.rejects(pay(), /finality/)
  rpc.height += 20
  await assert.rejects(pay(), /finality/)
  assert.notEqual(rpc.submissions[0], rpc.submissions[1])
  const earlier = rpc.finalize(rpc.submissions[0])
  assert.equal(ledger.db.prepare('SELECT signature FROM payout_history').get()?.signature, earlier)
  assert.equal(await pay(), earlier)
  // Legacy databases may have only the replacement signature left.
  ledger.db.exec('DELETE FROM payout_history')
  assert.equal(await pay(), earlier)
  ledger.db.exec('DELETE FROM txjobs')
  await assert.rejects(
    payDevnetClaim(ledger, rpc, treasury, id, wallet, 999999),
    /marker_history_unverified/,
  )
  rpc.finalized.clear()
  await settle(ledger, ledger.entry(id)!, pay)
  const summary = settlementSummary(ledger, ledger.entry(id)!)
  assert.equal(summary.reason, 'marker_history_unverified')
  assert.equal(summary.status, 'reconciliation')
  assert.equal(rpc.submissions.length, 2)
  assert.throws(
    () => ledger.insert({ ...fixture.receipt, mint: 'next', reserve: 1 }, 1000000),
    /reserve/,
  )
})
test('one blocked wallet leaves the reserve allocated while other wallets receive their rounded shares', async () => {
  const ledger = new Ledger(':memory:')
  const id = issued(ledger, ['a', 'b', 'c'])
  await settle(ledger, ledger.entry(id)!, async (_id, wallet, amount) => {
    assert.equal(amount, 333333)
    if (wallet === 'a') throw Error('unavailable')
    return wallet
  })
  assert.equal(ledger.entry(id)!.payments.length, 2)
  assert.equal(settlementSummary(ledger, ledger.entry(id)!).status, 'reconciliation')
  await settle(ledger, ledger.entry(id)!, async (_id, wallet) => {
    assert.equal(wallet, 'a')
    return wallet
  })
  assert.equal(
    ledger.entry(id)!.payments.reduce((total, p) => total + p.amount, 0),
    999999,
  )
  assert.equal(settlementSummary(ledger, ledger.entry(id)!).status, 'paid')
})
test('only a 24h loss with claimants pays after both horizons have resolved', async () => {
  for (const match of ['win', 'tie', 'unmatched', 'loss'] as const) {
    const ledger = new Ledger(':memory:')
    const id = issued(ledger, match === 'loss' ? [] : ['claimant'], match)
    const pay = async (): Promise<string> => assert.fail('unexpected transfer')
    const final = ledger.entry(id)!.results.find((r) => r.horizon === 24)!
    ledger.db.prepare('DELETE FROM outcomes WHERE id=? AND horizon=24').run(id)
    await settle(ledger, ledger.entry(id)!, pay)
    assert.equal(settlementSummary(ledger, ledger.entry(id)!).status, 'awaiting_outcomes')
    ledger.save(id, final)
    await settle(ledger, ledger.entry(id)!, pay)
    assert.equal(settlementSummary(ledger, ledger.entry(id)!).status, 'no_payout')
  }
})
