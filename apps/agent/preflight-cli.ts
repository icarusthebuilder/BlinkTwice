import { CoinGecko } from '@receipts/engine/market'
import { checkMarket } from '@receipts/engine/preflight-market'

const key = process.env.COINGECKO_API_KEY
const reports = await Promise.allSettled([
  checkMarket(key ? new CoinGecko(key) : undefined),
  ...(process.argv.includes('--market-only')
    ? []
    : [import('@receipts/engine/preflight-chain').then(({ checkFunding }) => checkFunding())]),
])
for (const [index, report] of reports.entries()) {
  if (report.status === 'rejected') {
    console.error(
      'unverified | ' + ['Market', 'Funding'][index] + ' | Check configuration and retry.',
    )
    process.exitCode = 1
    continue
  }
  for (const { status, name, detail } of report.value) {
    console.log([status, name, detail].join(' | '))
    if (status !== 'pass') process.exitCode = 1
  }
}
