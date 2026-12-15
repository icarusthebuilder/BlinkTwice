import { computed, shallowReactive, shallowRef, type Ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { FeedData, FeedPayloads } from '@receipts/contracts/agent-api'
import { useAgentFeed } from '../../api/useAgentFeed'
import { activityToken, forecastCopy, outcomeCopy, payoutCopy, scanCopy } from './activity-copy'

interface FeedRow {
  ratingKey?: string
  cursor: number
  mode: 'demo' | 'live'
  title: string
  summary: string
  to: RouteLocationRaw
}

export function useActivityFeed(runFinished: (run: FeedData<'run.finished'>) => void): {
  rows: Ref<FeedRow[]>
  connection: Ref<string>
} {
  const rows = shallowRef<FeedRow[]>([])
  const tokenNames = shallowReactive(new Map<string, string>())
  function record<K extends keyof FeedPayloads>(
    format: (payload: FeedData<K>) => Omit<FeedRow, 'cursor' | 'mode'>,
  ): (payload: FeedData<K>, cursor: number) => void {
    return (payload, cursor) => {
      if (rows.value.some((row) => row.cursor === cursor)) return
      if (rows.value.length === 50 && cursor < rows.value[49].cursor) return
      const row = { ...format(payload), mode: payload.mode, cursor }
      rows.value = [...rows.value, row].sort((a, b) => b.cursor - a.cursor).slice(0, 50)
    }
  }
  const rating = (id: string, horizon?: number): RouteLocationRaw => ({
    name: 'rating',
    params: { id },
    query: horizon ? { horizon } : {},
  })
  const { connection } = useAgentFeed({
    'run.finished': record((run) => {
      runFinished(run)
      return {
        ...scanCopy(run),
        to: { name: 'scan-run', params: { id: run.id } },
      }
    }),
    'rating.created': record((receipt) => {
      const token = activityToken(receipt)
      if (token) {
        tokenNames.set(receipt.mode + '/' + receipt.id, token)
        if (tokenNames.size > 100) tokenNames.delete(tokenNames.keys().next().value!)
      }
      return { ...forecastCopy(receipt), to: rating(receipt.id) }
    }),
    'rating.resolved': record((result) => ({
      ...outcomeCopy(result),
      ratingKey: result.mode + '/' + result.id,
      to: rating(result.id, result.horizon),
    })),
    'payout.sent': record((payment) => ({
      ...payoutCopy(payment),
      ratingKey: payment.mode + '/' + payment.id,
      to: rating(payment.id, payment.horizon),
    })),
  })
  const labeledRows = computed(() =>
    rows.value.map((row) => {
      const token = row.ratingKey && tokenNames.get(row.ratingKey)
      return token ? { ...row, title: token + ': ' + row.title } : row
    }),
  )
  return { rows: labeledRows, connection }
}
