import { CoinGecko, describeIssue, now } from './market'
import type { MarketIssue } from './market'
import { observeForecastInputs } from './forecast-inputs'
import { fieldAt } from './receipt-values'
import { check } from './readiness'
import type { ReadinessCheck } from './readiness'
import { readRatingEvidence, toolSources } from './v2/rating-evidence'

const remedies: Record<MarketIssue, string> = {
  access_denied: 'Check the Pro API key and its endpoint permissions.',
  rate_limited: 'Retry after the provider rate limit resets.',
  malformed_response: 'Check the response against the saved CoinGecko contract.',
  not_found: 'Retry with a newly discovered sample.',
  provider_unavailable: 'Check provider connectivity and retry.',
}

function marketCheck(name: string, issue?: MarketIssue): ReadinessCheck {
  if (!issue) return check(name, 'pass', 'Response matched the endpoint contract.')
  return check(name, issue === 'not_found' ? 'unverified' : 'fail', issue + '. ' + remedies[issue])
}

export async function checkMarket(market?: CoinGecko): Promise<ReadinessCheck[]> {
  if (!market)
    return [
      check('CoinGecko key', 'fail', 'Configure COINGECKO_API_KEY.'),
      check('Discovery, evidence and OHLCV', 'unverified', 'A Pro API key is required.'),
    ]
  const { pools, feeds } = await market.discoverFeeds()
  const checks = feeds.map(({ path, issue }) => marketCheck(path, issue))
  const sample = pools[0]
  if (!sample) {
    checks.push(
      check(
        'Evidence and OHLCV',
        'unverified',
        'Retry when discovery supplies an eligible sample.',
      ),
    )
    return checks
  }

  const snapshots = await market.evidence(sample)
  const facts = Object.values(observeForecastInputs(sample, snapshots, 'live'))
  const token = '/onchain/networks/solana/tokens/' + sample.mint
  for (const snapshot of snapshots) {
    const result = marketCheck(snapshot.path, snapshot.issue)
    if (snapshot.available) {
      const fields = facts
        .filter((fact) => fact.source === snapshot.path)
        .map((fact) => fact.field + '=' + (fact.value ?? 'unknown'))
      if (snapshot.path === token + '/info')
        fields.push(
          'coingecko_coin_id=' +
            (snapshot.fields.coingecko_coin_id === null ? 'unlisted' : 'listed'),
        )
      if (
        [token, token + '/info', '/onchain/networks/solana/pools/' + sample.pool].includes(
          snapshot.path,
        )
      )
        fields.push(
          'launchpad_details.completed=' +
            (fieldAt(snapshot.fields, 'launchpad_details.completed') ?? 'unknown'),
        )
      result.detail += ' ' + fields.join(', ')
    }
    checks.push(result)
  }
  try {
    const { candles } = await market.candles(sample.pool, now())
    checks.push(
      candles.length
        ? check('Five-minute OHLCV', 'pass', candles.length + ' five-minute candles parsed.')
        : check('Five-minute OHLCV', 'unverified', 'Retry when the sample pool has candles.'),
    )
  } catch (error) {
    checks.push(marketCheck('Five-minute OHLCV', describeIssue(error)))
  }
  const sources = toolSources(sample, now())
  for (const tool of ['get_top_traders', 'get_pool_trades'] as const) {
    const { source, issue, fields } = await readRatingEvidence(tool, sources[tool], market, now)
    if (issue === 'no_measurements')
      checks.push(check(source, 'unverified', 'Sample contains no usable measurement.'))
    else if (issue) checks.push(marketCheck(source, issue))
    else checks.push(check(source, 'pass', fields[0].field + '=' + fields[0].value + ' USD'))
  }
  return checks
}
