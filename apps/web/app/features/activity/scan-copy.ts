const explanations: Record<string, string> = {
  no_api_key: 'No analyst API key was configured.',
  provider_failure: 'The analyst provider could not complete the request.',
  tool_budget: 'The analyst reached its tool limit.',
  invalid_rating: 'The analyst returned an invalid rating.',
  invalid_tool: 'The analyst requested an invalid tool.',
  scan_limit: 'The scan reached its candidate limit.',
  missing_pool_age: 'Pool age was unavailable.',
  pool_age_out_of_range: 'Pool age was outside the eligible range.',
  insufficient_reserve: 'Pool reserves did not meet the minimum.',
  insufficient_hour_volume: 'Hourly trading volume did not meet the minimum.',
  issuance_pending: 'An earlier issuance was still pending.',
  mint_cooldown: 'The token was still in its cooldown period.',
  another_pool_selected: 'Another pool was selected for this token.',
  invalid_gt_score: 'The GeckoTerminal score was missing or invalid.',
  malformed_row: 'The source returned an incomplete or invalid pool record.',
}

export function scanLabel(value: string): string {
  if (Object.hasOwn(explanations, value)) return explanations[value]
  return value.replaceAll('_', ' ')
}

export function discoveryLabel(source: string): string {
  const path = source.split('?')[0]
  if (path === '/onchain/networks/solana/new_pools') return 'New Solana pools'
  if (path === '/onchain/networks/solana/dexes/pumpswap/pools') return 'PumpSwap pools'
  if (path === '/onchain/pools/megafilter') return 'Filtered pool search'
  return scanLabel(source)
}
