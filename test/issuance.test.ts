import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js'
import type { ParsedTransactionWithMeta } from '@solana/web3.js'
import bs58 from 'bs58'
import { Ledger } from '@receipts/engine/ledger'
import { ReceiptIssuer } from '@receipts/engine/issuance'
import { mainnetGenesis } from '@receipts/engine/clusters'
import { memoProgram, receiptMemo, verifyCommitment } from '@receipts/engine/commitment-proof'
import { api } from './nitro-http'
import type { ApiRuntime } from '../apps/web/server/runtime'
import type { Entry } from '@receipts/engine/domain'
import { signedJob } from '@receipts/engine/transaction-journal'

const original: Entry = JSON.parse(
  readFileSync(new URL('./fixtures/v1-receipt.json', import.meta.url), 'utf8'),
)
const receipt = { ...original.receipt, mode: 'live' as const }
const reference = receipt.reference[0]
const publisher = Keypair.generate()

class ScriptedRpc {
  genesis = mainnetGenesis
  height = 50
  wires: string[] = []
  blockhashes = 0
  offline = false
  finalized: ParsedTransactionWithMeta | null = null

  async getGenesisHash() {
    return this.genesis
  }
  async getParsedTransaction(_sig: string, options?: { commitment?: string } | string) {
    assert.deepEqual(options, { commitment: 'finalized', maxSupportedTransactionVersion: 0 })
    if (this.offline) throw Error('offline')
    return this.finalized
  }
  async getLatestBlockhash() {
    this.blockhashes++
    return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 99 }
  }
  async getBlockHeight() {
    return this.height
  }
  async sendRawTransaction(wire: Uint8Array) {
    this.wires.push(Buffer.from(wire).toString('base64'))
    return bs58.encode(Transaction.from(wire).signature!)
  }
  async confirmTransaction() {
    return { context: { slot: 42 }, value: { err: null } }
  }
}

function transaction(signature: string, id: string, time: number): ParsedTransactionWithMeta {
  return {
    slot: 42,
    blockTime: time,
    meta: { err: null, fee: 5000, preBalances: [], postBalances: [] },
    transaction: {
      signatures: [signature],
      message: {
        accountKeys: [{ signer: true, writable: true, pubkey: publisher.publicKey }],
        recentBlockhash: SystemProgram.programId.toBase58(),
        instructions: [{ program: 'spl-memo', programId: memoProgram, parsed: receiptMemo(id) }],
      },
    },
  }
}

function allocated(ledger: Ledger): number {
  return Number(
    ledger.db
      .prepare('SELECT COALESCE(SUM(reserve),0) AS total FROM receipts WHERE closed=0')
      .get()!.total,
  )
}

test('file-backed restart after reservation, signing, broadcast and finality converges on one issuance', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'receipt-issuance-'))
  const path = join(dir, 'recovery.sqlite')
  let ledger = new Ledger(path)
  const rpc = new ScriptedRpc()
  let clock = reference + 350
  const advance = (id: string) =>
    new ReceiptIssuer(ledger, rpc, publisher, () => clock).advance(id, reference)
  const reopen = () => {
    ledger.db.close()
    ledger = new Ledger(path)
  }
  try {
    const id = ledger.insert(receipt, receipt.reserve)
    assert.ok(receipt.reserve > 0)
    reopen()
    rpc.offline = true
    await Promise.all([advance(id), advance(id)])
    const job = signedJob(ledger, 'anchor/' + id)!
    assert.equal(rpc.wires.length, 0)
    assert.equal(allocated(ledger), receipt.reserve)
    assert.equal(ledger.pendingReceipts()[0].reason, 'rpc_unavailable')
    reopen()
    rpc.offline = false
    await advance(id)
    reopen()
    await advance(id)
    assert.deepEqual(rpc.wires, [job.wire, job.wire])
    const tx = Transaction.from(Buffer.from(job.wire, 'base64'))
    assert.ok(tx.verifySignatures())
    assert.equal(tx.instructions[0].data.toString(), receiptMemo(id))
    rpc.height = 100
    await advance(id)
    assert.equal(ledger.pendingReceipts()[0].reason, 'awaiting_archival_proof')
    clock = reference + 650
    rpc.height = 50
    await advance(id)
    assert.equal(rpc.wires.length, 2)
    assert.equal(allocated(ledger), receipt.reserve)
    rpc.finalized = transaction(job.signature, id, reference + 300)
    reopen()
    await Promise.all([advance(id), advance(id)])
    assert.equal(ledger.entry(id)?.start, reference + 300)
    assert.equal(ledger.entry(id)?.signature, job.signature)
    assert.equal(ledger.entries().length, 1)
    assert.equal(ledger.pendingReceipts().length, 0)
    assert.equal(ledger.db.prepare('SELECT COUNT(*) AS n FROM txjobs').get()!.n, 1)
    assert.equal(allocated(ledger), receipt.reserve)
  } finally {
    ledger.db.close()
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file))
    rmdirSync(dir)
  }
})

const invalidProofs: [string, (tx: ParsedTransactionWithMeta) => void][] = [
  [
    'wrong_signer',
    (tx) => {
      tx.transaction.message.accountKeys[0].signer = false
    },
  ],
  [
    'wrong_memo',
    (tx) => {
      tx.transaction.message.instructions[0].programId = SystemProgram.programId
    },
  ],
  [
    'wrong_memo',
    (tx) => {
      tx.transaction.message.instructions = [
        { program: 'spl-memo', programId: memoProgram, parsed: receiptMemo('other') },
      ]
    },
  ],
  [
    'transaction_failed',
    (tx) => {
      tx.meta!.err = { BlockhashNotFound: null }
    },
  ],
  [
    'outside_reference_window',
    (tx) => {
      tx.blockTime = reference + 299
    },
  ],
  [
    'outside_reference_window',
    (tx) => {
      tx.blockTime = reference + 600
    },
  ],
]

test('worker rejects definitive mismatches atomically and read-only verification gives the same reason', async () => {
  for (const [reason, mutate] of invalidProofs) {
    const db = new Ledger(':memory:')
    const id = db.insert(receipt, receipt.reserve)
    const rpc = new ScriptedRpc()
    const issuer = new ReceiptIssuer(db, rpc, publisher, () => reference + 320)
    await issuer.advance(id, reference)
    const signature = signedJob(db, 'anchor/' + id)!.signature
    rpc.finalized = transaction(signature, id, reference + 320)
    mutate(rpc.finalized)
    await issuer.advance(id, reference)
    assert.equal(db.entry(id)?.start, null)
    assert.equal(allocated(db), 0)
    assert.deepEqual(db.pendingReceipts(), [])
    assert.deepEqual(
      { ...db.rejectedReceipts()[0] },
      { id, mint: receipt.mint, signature, blockTime: rpc.finalized.blockTime, reason },
    )

    // Replay the same evidence against a previously issued receipt.
    const archive = new Ledger(':memory:')
    archive.insert(receipt, receipt.reserve)
    archive.confirm(id, reference + 320, signature)
    const verify: ApiRuntime['verifier'] = {
      verify: (commitment) => verifyCommitment(rpc, publisher.publicKey.toBase58(), commitment),
    }
    const response = await api(archive, 'live', { verifier: verify }).request(
      '/api/receipts/' + id + '/verify',
    )
    assert.deepEqual(await response.json(), {
      content: true,
      onchain: false,
      status: 'mismatch',
      time: rpc.finalized.blockTime,
      reason,
    })
    archive.db.close()
    db.db.close()
  }
})

test('unavailable proof keeps a signed receipt pending and the HTTP result indeterminate', async () => {
  const db = new Ledger(':memory:')
  const id = db.insert(receipt, receipt.reserve)
  const rpc = new ScriptedRpc()
  const issuer = new ReceiptIssuer(db, rpc, publisher, () => reference + 310)
  await issuer.advance(id, reference)
  const signature = signedJob(db, 'anchor/' + id)!.signature
  const archive = new Ledger(':memory:')
  archive.insert(receipt, receipt.reserve)
  archive.confirm(id, reference + 599, signature)
  const routes = api(archive, 'live', {
    verifier: {
      verify: (commitment) => verifyCommitment(rpc, publisher.publicKey.toBase58(), commitment),
    },
  })
  rpc.finalized = transaction(signature, id, reference + 599)
  for (const reason of ['wrong_cluster', 'rpc_unavailable', 'missing_metadata']) {
    rpc.genesis = reason === 'wrong_cluster' ? 'other' : mainnetGenesis
    rpc.offline = reason === 'rpc_unavailable'
    rpc.finalized.blockTime = reason === 'missing_metadata' ? null : reference + 599
    await issuer.advance(id, reference)
    assert.equal(db.pendingReceipts()[0].reason, reason)
    assert.equal(allocated(db), receipt.reserve)
    assert.deepEqual(await (await routes.request('/api/receipts/' + id + '/verify')).json(), {
      content: true,
      onchain: null,
      status: 'unavailable',
      reason,
    })
  }
  rpc.finalized.blockTime = reference + 598
  assert.equal(
    (await (await routes.request('/api/receipts/' + id + '/verify')).json()).reason,
    'start_mismatch',
  )
  rpc.finalized.blockTime = reference + 599
  await issuer.advance(id, reference)
  assert.equal(db.entry(id)?.start, reference + 599)
  assert.equal(
    (await (await routes.request('/api/receipts/' + id + '/verify')).json()).onchain,
    true,
  )
  db.db.close()
  archive.db.close()
})

test('unsigned expiration releases the reserve and legacy closed drafts report only known fields', async () => {
  const db = new Ledger(':memory:')
  const id = db.insert(receipt, receipt.reserve)
  const rpc = new ScriptedRpc()
  await new ReceiptIssuer(db, rpc, publisher, () => reference + 600).advance(id, reference)
  assert.equal(allocated(db), 0)
  assert.equal(rpc.blockhashes, 0)
  assert.equal(db.rejectedReceipts()[0].reason, 'expired_before_signing')
  db.db.prepare('DELETE FROM issuance_notes WHERE id=?').run(id)
  assert.deepEqual(
    { ...db.rejectedReceipts()[0] },
    { id, mint: receipt.mint, signature: null, blockTime: null, reason: 'legacy_closed' },
  )
  db.db.close()
})

test('live CLI verifies an exported receipt against an independent read-only RPC', async () => {
  const db = new Ledger(':memory:')
  const id = db.insert(receipt, receipt.reserve)
  const rpc = new ScriptedRpc()
  await new ReceiptIssuer(db, rpc, publisher, () => reference + 310).advance(id, reference)
  const signature = signedJob(db, 'anchor/' + id)!.signature
  rpc.finalized = transaction(signature, id, reference + 310)
  await new ReceiptIssuer(db, rpc, publisher, () => reference + 310).advance(id, reference)
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const call = JSON.parse(body)
    const result = call.method === 'getGenesisHash' ? mainnetGenesis : rpc.finalized
    assert.ok(['getGenesisHash', 'getTransaction'].includes(call.method))
    if (call.method === 'getTransaction') {
      assert.equal(call.params[0], signature)
      assert.equal(call.params[1].commitment, 'finalized')
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ jsonrpc: '2.0', id: call.id, result }))
  })
  const dir = mkdtempSync(join(tmpdir(), 'receipt-cli-'))
  const file = join(dir, 'receipt.json')
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const check = () =>
      promisify(execFile)(
        process.execPath,
        ['--import', 'tsx', 'apps/agent/verify.ts', file, publisher.publicKey.toBase58()],
        { env: { ...process.env, MAINNET_RPC_URL: 'http://127.0.0.1:' + address.port } },
      )
    writeFileSync(file, JSON.stringify(db.entry(id)))
    assert.match((await check()).stdout, /mainnet commitment and supplied outcomes verified/)
    rpc.finalized.blockTime = reference + 311
    await assert.rejects(check(), /start_mismatch/)
  } finally {
    server.close()
    db.db.close()
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name))
    rmdirSync(dir)
  }
})
