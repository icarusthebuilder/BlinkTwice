import { parseArgs } from 'node:util'
import { auditRating } from '@receipts/engine/v2/rating-audit'

try {
  const { values } = parseArgs({
    options: { 'base-url': { type: 'string' }, id: { type: 'string' } },
  })
  if (!values['base-url']) throw Error('Supply --base-url with the Receipts server origin.')
  const report = await auditRating(values['base-url'], values.id)
  console.log(JSON.stringify(report, null, 2))
  if (report.verdict === 'failed') {
    console.error('Commitment verification failed. Inspect verification.status and reason.')
    process.exitCode = 1
  } else if (report.verdict === 'inconclusive' || report.verdict === 'no_committed_rating') {
    console.error(
      'No conclusive commitment proof. Check issuance and verifier availability before retrying.',
    )
    process.exitCode = 2
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Rating audit failed.')
  process.exitCode = 1
}
