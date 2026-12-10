import { readFileSync } from 'node:fs'
import { clusterApiUrl, Connection } from '@solana/web3.js'
import { replayForecast } from '@receipts/engine/replay-forecast'
import { replayOutcomes } from '@receipts/engine/replay-outcomes'
import type { Entry } from '@receipts/engine/domain'
import { verifyCommitment } from '@receipts/engine/commitment-proof'

const [file, option] = process.argv.slice(2)
if (!file)
  throw Error(
    'Usage: npm run verify -- receipt.json [trusted-publisher-public-key | --forecast-only | --outcomes-only]',
  )
const entry: Entry = JSON.parse(readFileSync(file, 'utf8'))
const replay = replayForecast(entry)
if (option === '--forecast-only') {
  console.info(replay)
} else {
  const publisher = option
  const offline = option === '--outcomes-only'
  if (!offline && entry.receipt.mode === 'live') {
    if (!entry.signature || !publisher)
      throw Error('Live verification requires the trusted publisher and signature')
    const rpc = new Connection(
      process.env.MAINNET_RPC_URL || clusterApiUrl('mainnet-beta'),
      'finalized',
    )
    const proof = await verifyCommitment(rpc, publisher, {
      id: entry.id,
      signature: entry.signature,
      referenceTime: entry.receipt.reference[0],
      start: entry.start,
    })
    if (proof.status !== 'verified')
      throw Error('Mainnet proof ' + proof.status + ': ' + proof.reason)
  }
  const reports = replayOutcomes(entry)
  console.info(reports.length ? reports.join('\n') : 'No saved outcomes to replay.')
  if (!offline) {
    console.info(
      entry.receipt.mode === 'demo'
        ? 'Synthetic receipt and supplied outcomes verified.'
        : 'Publisher, mainnet commitment and supplied outcomes verified.',
    )
  }
}
