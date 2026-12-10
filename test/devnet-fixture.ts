import assert from 'node:assert/strict'
import { Keypair, SystemProgram, Transaction, type TransactionResponse } from '@solana/web3.js'
import bs58 from 'bs58'

export class DevnetFixture {
  height = 1
  marker = false
  accept = true
  readonly submissions: string[] = []
  readonly finalized = new Map<string, TransactionResponse>()
  getBlockHeight = async () => this.height
  getLatestBlockhash = async () => ({
    blockhash: Keypair.generate().publicKey.toBase58(),
    lastValidBlockHeight: this.height + 10,
  })
  getMinimumBalanceForRentExemption = async () => 1000000
  getAccountInfo = async () =>
    this.marker
      ? {
          data: Buffer.alloc(0),
          executable: false,
          owner: SystemProgram.programId,
          lamports: 1000000,
        }
      : null
  getTransaction = async (signature: string) => this.finalized.get(signature) ?? null
  getSignaturesForAddress = async () =>
    Array.from(this.finalized.keys(), (signature) => ({
      signature,
      err: null,
      slot: 5,
      memo: null,
    }))
  sendRawTransaction = async (wire: Uint8Array) => {
    if (!this.accept) throw Error('RPC offline')
    this.submissions.push(Buffer.from(wire).toString('base64'))
    return bs58.encode(Transaction.from(wire).signature!)
  }
  finalize(wire: string): string {
    assert.equal(this.marker, false)
    const tx = Transaction.from(Buffer.from(wire, 'base64'))
    const signature = bs58.encode(tx.signature!)
    this.finalized.set(signature, {
      slot: 5,
      meta: { err: null, fee: 5000, preBalances: [], postBalances: [] },
      transaction: { message: tx.compileMessage(), signatures: [signature] },
    })
    this.marker = true
    return signature
  }
}
