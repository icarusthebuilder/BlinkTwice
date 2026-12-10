import { evaluationCohort, horizons } from '@receipts/engine/evaluation'
import { scoreHorizon } from '@receipts/engine/scorecard'
import { getRequestURL } from 'h3'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const entries = evaluationCohort(
    ledger.entries(),
    mode,
    getRequestURL(event).searchParams.get('version') ?? undefined,
  )
  return json({ mode, horizons: horizons.map((horizon) => scoreHorizon(entries, horizon)) })
})
