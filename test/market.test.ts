import assert from 'node:assert/strict'
import test from 'node:test'
import { checkMarket } from '@receipts/engine/preflight-market'
import { CoinGecko } from '@receipts/engine/market'
import { observeForecastInputs } from '@receipts/engine/forecast-inputs'
import { readRatingEvidence } from '@receipts/engine/v2/rating-evidence'

const mint = '2'.repeat(32)
const pool = { mint, pool: '3'.repeat(32), liquidity: 80, name: 'Fixture', sources: [] }
function discovery(address: string, liquidity: number) {
  return {
    attributes: {
      address,
      name: pool.name,
      reserve_in_usd: String(liquidity),
      pool_created_at: new Date(Date.now() - 60000).toISOString(),
    },
    relationships: { base_token: { data: { id: 'solana_' + mint } } },
  }
}

function market(reply: (path: string) => Response): CoinGecko {
  return new CoinGecko('', async (url) => reply(String(url).split('/api/v3')[1]))
}
function snapshot(attributes: object): Response {
  return Response.json({ data: { attributes } })
}

test('two successful discovery feeds pin the most liquid pool and keep both sources', async () => {
  const api = market((path) => {
    if (path.includes('megafilter')) return new Response(null, { status: 429 })
    const rows = path.endsWith('new_pools')
      ? [null, discovery('4'.repeat(32), 50)]
      : [discovery(pool.pool, 80)]
    return Response.json({ data: rows })
  })
  const [candidate, ...others] = await api.discover()
  assert.deepEqual(others, [])
  assert.equal(candidate.pool, pool.pool)
  assert.deepEqual(candidate.sources, [
    '/onchain/networks/solana/new_pools',
    '/onchain/networks/solana/dexes/pumpswap/pools',
  ])
})

test('discovery distinguishes a valid empty feed from unusable feeds', async () => {
  assert.deepEqual(await market(() => Response.json({ data: [] })).discover(), [])
  await assert.rejects(
    market(() => Response.json({ data: [{}] })).discover(),
    /All discovery feeds unavailable/,
  )
})

test('endpoint contracts preserve raw evidence, sparse fields and measured zeros', async () => {
  const api = market((path) => {
    if (path.includes('/pools/'))
      return snapshot({ reserve_in_usd: '80', transactions: { h1: { buys: 0, sells: 6 } } })
    if (path.endsWith('/info'))
      return snapshot({
        coingecko_coin_id: null,
        gt_score: 0,
        holders: { count: 40 },
        mint_authority: 'no',
      })
    if (path.includes('/top_holders?'))
      return snapshot({ holders: [{ unrealized_pnl_usd: '-3.5' }] })
    if (path.includes('/holders_chart?'))
      return snapshot({ token_holders_list: [['2026-01-01T00:00:00Z', 30]] })
    if (path.endsWith('/top_traders')) return snapshot({ traders: [{ realized_pnl_usd: '0' }] })
    return snapshot({ launchpad_details: { completed: true } })
  })
  const evidence = await api.evidence(pool)
  assert.ok(evidence.every((s) => s.available))
  assert.deepEqual(evidence.at(-1)?.fields.launchpad_details, { completed: true })
  const values = Object.fromEntries(
    Object.values(observeForecastInputs(pool, evidence, 'live')).map((f) => [f.label, f.value]),
  )
  assert.equal(values['Top ten holders'], null)
  assert.equal(values['GT Score'], 0)
  assert.equal(values['Hourly buys'], 0)
  assert.equal(values['Leading trader realized PnL'], 0)
  assert.equal(values['Largest holder unrealized PnL'], -3.5)
  assert.equal(values['First holder count in chart'], 30)
})

test('partial evidence records safe failure categories for each endpoint', async () => {
  const api = market((path) => {
    if (path.includes('/pools/')) return snapshot({ transactions: { h1: { buys: 'unknown' } } })
    if (path.endsWith('/info')) return snapshot({ gt_score: 80 })
    if (path.includes('/top_holders?')) return new Response(null, { status: 403 })
    if (path.includes('/holders_chart?')) return new Response(null, { status: 429 })
    if (path.endsWith('/top_traders')) return snapshot({ traders: {} })
    return new Response(null, { status: 503 })
  })
  const evidence = await api.evidence(pool)
  assert.deepEqual(
    evidence.map((s) => s.issue),
    [
      'malformed_response',
      'malformed_response',
      'access_denied',
      'rate_limited',
      'malformed_response',
      'provider_unavailable',
    ],
  )
  assert.ok(evidence.every((s) => !s.available && Object.keys(s.fields).length === 0))
})

test('OHLCV validates six-column candles and returns ordered timestamp/close pairs', async () => {
  const api = market((path) => {
    assert.ok(
      path.endsWith(
        '/ohlcv/minute?aggregate=5&currency=usd&token=base&limit=300&before_timestamp=1200',
      ),
    )
    return snapshot({
      ohlcv_list: [
        [900, 1, 2, 0, 0, 10],
        [600, 1, 2, 0, 1.5, 20],
      ],
    })
  })
  assert.deepEqual((await api.candles(pool.pool, 1200)).candles, [
    [600, 1.5],
    [900, 0],
  ])
  await assert.rejects(
    market(() => snapshot({ ohlcv_list: [[900, 1, 2, 0]] })).candles(pool.pool, 1200),
  )
})
test('preflight checks each market endpoint and keeps probing after a denied discovery feed', async () => {
  for (const healthy of [true, false]) {
    const api = market((path) => {
      if (path.includes('megafilter') && !healthy) return new Response(null, { status: 403 })
      if (path.includes('new_pools') || path.includes('megafilter') || path.includes('pumpswap'))
        return Response.json({ data: [discovery(pool.pool, 80)] })
      if (path.includes('/ohlcv/')) return snapshot({ ohlcv_list: [[1, 1, 1, 1, 1, 1]] })
      if (path.includes('holders_chart')) return snapshot({ token_holders_list: [] })
      if (path.includes('top_holders'))
        return healthy ? snapshot({ holders: [] }) : new Response(null, { status: 429 })
      if (path.endsWith('/top_traders?sort=realized_pnl_usd_desc'))
        return snapshot({ traders: healthy ? [{ realized_pnl_usd: 0 }] : [] })
      if (path.endsWith('/pools/' + pool.pool + '/trades'))
        return Response.json({ data: healthy ? [trade('sell', 0, 0)] : [{}] })
      if (path.includes('top_traders'))
        return snapshot({ traders: healthy ? [] : 'private-provider-detail' })
      if (path.endsWith('/info'))
        return snapshot({
          coingecko_coin_id: null,
          gt_score: 0,
          launchpad_details: { completed: false },
        })
      return snapshot({})
    })
    const results = await checkMarket(api)
    assert.equal(results.length, 12)
    const [sorted, sells] = results.slice(-2)
    assert.deepEqual(
      [sorted.status, sells.status],
      healthy ? ['pass', 'pass'] : ['unverified', 'fail'],
    )
    if (healthy) {
      assert.match(sorted.detail, /realized_pnl_usd=0 USD/)
      assert.match(sells.detail, /largest_sampled_sell=0 USD/)
    }
    const info = results.find((row) => row.name.endsWith('/info'))!.detail
    assert.match(info, /gt_score=0/)
    assert.match(info, /holders.count=unknown/)
    assert.match(info, /launchpad_details.completed=false/)
    assert.match(info, /coingecko_coin_id=unlisted/)
    assert.equal(results.filter((result) => result.status === 'pass').length, healthy ? 12 : 7)
    if (!healthy) {
      const report = JSON.stringify(results)
      for (const category of ['access_denied', 'rate_limited', 'malformed_response'])
        assert.match(report, new RegExp(category))
      assert.doesNotMatch(report, /private-provider-detail/)
    }
  }
})

function trade(kind: string, second: number, volume: number) {
  return {
    attributes: {
      kind,
      block_timestamp: new Date(second * 1000).toISOString(),
      volume_in_usd: volume,
    },
  }
}

test('v2 probes preserve negative PnL and select only observed sells within the sample', async () => {
  const clock = () => 10
  const trader = await readRatingEvidence(
    'get_top_traders',
    '/sorted',
    market(() => snapshot({ traders: [{ realized_pnl_usd: '-4' }, { realized_pnl_usd: -8 }] })),
    clock,
  )
  assert.equal(trader.fields[0].value, -4)
  const sales = [trade('sell', 10, 4), trade('sell', 7, 2)]
  const excluded = [trade('buy', 9, 80), trade('sell', 11, 70)]
  for (const rows of [sales.concat(excluded), excluded, []]) {
    const result = await readRatingEvidence(
      'get_pool_trades',
      '/trades',
      market(() => Response.json({ data: rows })),
      clock,
    )
    assert.equal(result.fields[0]?.value, rows.length === 4 ? 4 : undefined)
    assert.equal(result.issue, rows.length === 4 ? null : 'no_measurements')
  }
})

test('preflight leaves downstream probes unverified for empty discovery or a missing key', async () => {
  const empty = await checkMarket(market(() => Response.json({ data: [] })))
  assert.deepEqual(
    empty.map((result) => result.status),
    ['pass', 'pass', 'pass', 'unverified'],
  )
  assert.deepEqual(
    (await checkMarket()).map((result) => result.status),
    ['fail', 'unverified'],
  )
})
