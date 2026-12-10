import { evaluationCohort } from '@receipts/engine/evaluation'
import { forwardEvaluation } from '@receipts/engine/calibration'
import { getRequestURL } from 'h3'
import { apiHandler, json } from '../../http'

export default apiHandler((event) => {
  const { ledger, mode } = event.context.receipts

  const version = getRequestURL(event).searchParams.get('version') ?? undefined
  const entries = evaluationCohort(ledger.entries(), mode, version)
  const horizons = ([6, 24] as const).map((horizon) => forwardEvaluation(entries, horizon))
  return json({ mode, horizons })
})
