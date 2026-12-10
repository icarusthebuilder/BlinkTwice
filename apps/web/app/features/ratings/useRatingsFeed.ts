import { onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import type { RatingList } from '@receipts/contracts/rating-api'
import { readRatings } from '../../api/ratings'
import { useAgentFeed } from '../../api/useAgentFeed'

export function useRatingsFeed(): {
  result: Ref<RatingList | undefined>
  error: Ref<string>
  connection: ReturnType<typeof useAgentFeed>['connection']
  retry: () => void
} {
  const result = shallowRef<RatingList>()
  const error = ref('')
  const lifetime = new AbortController()
  let reading = false
  let pending = false
  let timer: number | undefined

  function scheduleRead(): void {
    pending = true
    if (!reading && timer === undefined) timer = window.setTimeout(refresh, 75)
  }

  async function refresh(): Promise<void> {
    timer = undefined
    pending = false
    reading = true
    try {
      result.value = await readRatings(lifetime.signal)
      error.value = ''
    } catch {
      if (!lifetime.signal.aborted) {
        error.value = result.value ? 'Could not refresh ratings.' : 'Could not load ratings.'
      }
    } finally {
      reading = false
      if (pending && !lifetime.signal.aborted) scheduleRead()
    }
  }

  const { connection, reconnect } = useAgentFeed(
    { 'rating.created': scheduleRead, 'rating.resolved': scheduleRead },
    scheduleRead,
  )
  function retry(): void {
    if (connection.value === 'Disconnected' || connection.value === 'Reconnecting') reconnect()
    scheduleRead()
  }
  onScopeDispose(() => {
    window.clearTimeout(timer)
    lifetime.abort()
  })
  scheduleRead()
  return { result, error, connection, retry }
}
