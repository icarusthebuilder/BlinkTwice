import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Connection, Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { claimBytes } from '@receipts/contracts/claim-message'
import { MainnetFixture } from '@receipts/engine/demo/mainnet-fixture'
import { clockMarket, demoStart } from '@receipts/engine/demo/rating-market'
import { ReceiptIssuer } from '@receipts/engine/issuance'
import { Ledger } from '@receipts/engine/ledger'
import { ratingIssuanceStore } from '@receipts/engine/v2/issued-receipt'
import { RatingWorker } from '@receipts/engine/v2/lifecycle-worker'
import { workerSigner } from '@receipts/engine/worker-signer'
import { openRuntime } from '../apps/web/server/runtime'
import { api } from './nitro-http'

function configure(t: TestContext, settings: Record<string, string>): void {
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name]
    process.env[name] = value
    t.after(() => {
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
    })
  }
}

test('live web reads the worker ledger, verifies the publisher and accepts claims without signer files', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'receipts-public-web-'))
  const filename = join(directory, 'live.sqlite')
  const clock = () => demoStart
  const publisher = Keypair.generate()
  const rpc = new MainnetFixture(publisher, clock)
  configure(t, {
    RECEIPTS_MODE: 'live',
    RECEIPTS_LEDGER_PATH: filename,
    COINGECKO_API_KEY: 'offline-fixture',
    MAINNET_PUBLISHER_PUBLIC_KEY: publisher.publicKey.toBase58(),
    MAINNET_RPC_URL: 'http://127.0.0.1:1',
    MAINNET_KEYPAIR_PATH: join(directory, 'missing-mainnet'),
    DEVNET_KEYPAIR_PATH: join(directory, 'missing-devnet'),
    DEVNET_RPC_URL: 'unused-by-web',
  })
  const storage = new Ledger(filename)
  try {
    const issuer = new ReceiptIssuer(storage, rpc, publisher, clock, ratingIssuanceStore(storage))
    await new RatingWorker(
      storage,
      clockMarket(clock),
      {
        ratingIssuer: issuer,
        balance: async () => 2_000_000,
        pay: async () => assert.fail('No payment is due'),
      },
      clock,
      null,
    ).scan()
  } finally {
    storage.db.close()
  }
  const runtime = await openRuntime()
  const genesis = t.mock.method(Connection.prototype, 'getGenesisHash', rpc.getGenesisHash)
  const transactions = t.mock.method(
    Connection.prototype,
    'getParsedTransaction',
    rpc.getParsedTransaction,
  )
  try {
    const routes = api(runtime.ledger, runtime.mode, { ...runtime, clock })
    const list = await (await routes.request('/api/ratings')).json()
    assert.equal(list.mode, 'live')
    assert.equal(list.items.length, 1)
    const id = list.items[0].id
    const path = '/api/ratings/' + id
    const verify = async () => (await routes.request(path + '/verify')).json()
    assert.equal((await verify()).onchain, true)
    transactions.mock.mockImplementation(async (signature: string) => {
      const tx = await rpc.getParsedTransaction(signature)
      assert.ok(tx)
      tx.transaction.message.accountKeys[0].pubkey = Keypair.generate().publicKey
      return tx
    })
    assert.equal((await verify()).reason, 'wrong_signer')
    genesis.mock.mockImplementation(async () => {
      throw Error('RPC offline')
    })
    const unavailable = await verify()
    assert.equal(unavailable.onchain, null)
    assert.equal(unavailable.reason, 'rpc_unavailable')
    assert.equal((await routes.request(path)).status, 200)
    const keys = generateKeyPairSync('ed25519')
    const wallet = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
    const signature = bs58.encode(sign(null, claimBytes(id, wallet), keys.privateKey))
    const claim = await routes.request(path + '/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet, signature }),
    })
    assert.equal(claim.status, 201)
  } finally {
    runtime.ledger.db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('worker requires a signer matching the public identity configured for verification', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'receipts-worker-signer-'))
  const filename = join(directory, 'ephemeral-test-key.json')
  const publisher = Keypair.generate()
  try {
    writeFileSync(filename, JSON.stringify(Array.from(publisher.secretKey)), { mode: 0o600 })
    configure(t, {
      MAINNET_KEYPAIR_PATH: filename,
      MAINNET_PUBLISHER_PUBLIC_KEY: publisher.publicKey.toBase58(),
    })
    assert.ok(workerSigner('mainnet-beta').publicKey.equals(publisher.publicKey))
    process.env.MAINNET_PUBLISHER_PUBLIC_KEY = Keypair.generate().publicKey.toBase58()
    assert.throws(() => workerSigner('mainnet-beta'), /must match/)
    delete process.env.MAINNET_PUBLISHER_PUBLIC_KEY
    assert.throws(() => workerSigner('mainnet-beta'), /valid MAINNET_PUBLISHER_PUBLIC_KEY/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
