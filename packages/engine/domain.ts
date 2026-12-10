export { resolve } from './resolution'
import { citeFactors, defaultSelection, deriveForecast } from './forecast'
import type { ForecastTrace } from './forecast'
import { rules } from './methodology'
import { digest } from './receipt-values'

export { rules } from './methodology'
export { canonical, digest, fieldAt, numberOf } from './receipt-values'

import type { Pool, Snapshot, Candle, Mode, Receipt } from '@receipts/contracts/receipts'
export type {
  Pool,
  Snapshot,
  Candle,
  Mode,
  Receipt,
  Horizon,
  Entry,
  Resolution,
  Fact,
} from '@receipts/contracts/receipts'

export function makeReceipt(
  pool: Pool,
  evidence: Snapshot[],
  reference: Candle,
  mode: Mode,
  issued: number,
): Receipt & { forecastTrace: ForecastTrace } {
  const forecast = deriveForecast(pool, evidence, mode)
  return {
    ...pool,
    mode,
    issued,
    reference,
    evidence,
    rules,
    evidenceHash: digest(evidence),
    methodHash: digest(rules),
    ...forecast,
    ...citeFactors(forecast.forecastTrace, defaultSelection(forecast.forecastTrace)),
  }
}
