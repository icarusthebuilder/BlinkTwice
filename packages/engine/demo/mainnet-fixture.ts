import { Keypair, Transaction, type ParsedTransactionWithMeta } from '@solana/web3.js'
import bs58 from 'bs58'
import { mainnetGenesis } from '../clusters'

export class MainnetFixture {
  private finalized = new Map<string, ParsedTransactionWithMeta>()
  constructor(
    readonly publisher: Keypair,
    readonly time: () => number,
    readonly wrongMemo = false,
  ) {}
  getGenesisHash = async () => mainnetGenesis
  getLatestBlockhash = async () => ({
    blockhash: Keypair.generate().publicKey.toBase58(),
    lastValidBlockHeight: 100,
  })
  getBlockHeight = async () => 1
  getParsedTransaction = async (signature: string) => this.finalized.get(signature) ?? null
  confirmTransaction = async () => ({ context: { slot: 1 }, value: { err: null } })
  sendRawTransaction = async (wire: Uint8Array) => {
    const tx = Transaction.from(wire)
    if (!tx.verifySignatures()) throw Error('Invalid simulated transaction signature')
    const signature = bs58.encode(tx.signature!)
    const ix = tx.instructions[0]
    this.finalized.set(signature, {
      slot: 1,
      blockTime: this.time(),
      meta: { err: null, fee: 5000, preBalances: [], postBalances: [] },
      transaction: {
        signatures: [signature],
        message: {
          accountKeys: [{ pubkey: this.publisher.publicKey, signer: true, writable: true }],
          recentBlockhash: tx.recentBlockhash!,
          instructions: [
            {
              programId: ix.programId,
              program: 'spl-memo',
              parsed: this.wrongMemo ? 'wrong' : ix.data.toString(),
            },
          ],
        },
      },
    })
    return signature
  }
}
