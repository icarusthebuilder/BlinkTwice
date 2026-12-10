import { shallowRef, type Ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { FeedData, FeedPayloads } from '@receipts/contracts/agent-api'
import { useAgentFeed } from '../../api/useAgentFeed'
import { percent } from '../../theme/format'
import { usdc } from '../ratings/rating-format'

interface FeedRow {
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
        title: 'Run finished',
        summary: 'Scan #' + run.id + ' · ' + run.status + ' · ' + run.confirmed + ' confirmed',
        to: { name: 'scan-run', params: { id: run.id } },
      }
    }),
    'rating.created': record((receipt) => ({
      title: 'Rating created',
      summary:
        receipt.mint +
        ' · ' +
        receipt.grade +
        ' · ' +
        percent(receipt.p24h) +
        ' collapse risk at 24h',
      to: rating(receipt.id),
    })),
    'rating.resolved': record((result) => ({
      title: 'Rating resolved',
      summary:
        result.horizon +
        'h · ' +
        (result.y ? 'Collapse' : 'Survived') +
        ' · Agent Brier ' +
        result.brierAgent +
        ' · GT Brier ' +
        result.brierBaseline,
      to: rating(result.id, result.horizon),
    })),
    'payout.sent': record((payment) => ({
      title: 'Payout sent',
      summary: payment.horizon + 'h · ' + usdc(payment.amountMicros) + ' · ' + payment.wallet,
      to: rating(payment.id, payment.horizon),
    })),
  })
  return { rows, connection }
}
