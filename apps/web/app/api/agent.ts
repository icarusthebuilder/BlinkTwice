import type { RunList, RunDetail } from '@receipts/contracts/agent-api'
import { apiUrl, requestJson } from './http'

export const readRuns = (): Promise<RunList> => requestJson(apiUrl('agent/runs?limit=20'))
export const readRun = (id: string): Promise<RunDetail> =>
  requestJson(apiUrl('agent/runs/' + encodeURIComponent(id)))
