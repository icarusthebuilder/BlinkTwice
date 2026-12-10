import { onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import type { FeedData, RunList } from '@receipts/contracts/agent-api'
import { readRuns } from '../../api/agent'

export function useRunHistory(): {
  history: Ref<RunList | undefined>
  error: Ref<string>
  refresh: () => Promise<void>
  runFinished: (event: FeedData<'run.finished'>) => void
} {
  const history = shallowRef<RunList>()
  const error = ref('')
  const finished = new Map<number, FeedData<'run.finished'>>()
  let loading = false
  let disposed = false
  let timer: number | undefined
  function checkUpdates(): void {
    if (disposed || loading || !history.value || !finished.size) return
    const runs = history.value.items
    const outdated = [...finished.values()].some((event) => {
      const known = runs.find((run) => run.id === event.id)
      return known
        ? known.status !== event.status
        : runs.length < 20 || event.id > runs[runs.length - 1].id
    })
    finished.clear()
    if (outdated) void refresh()
  }
  async function refresh(): Promise<void> {
    if (loading) return
    loading = true
    error.value = ''
    try {
      history.value = await readRuns()
    } catch {
      error.value = 'Could not load scan history.'
    } finally {
      loading = false
    }
    if (!error.value) checkUpdates()
  }
  function runFinished(event: FeedData<'run.finished'>): void {
    finished.set(event.id, event)
    window.clearTimeout(timer)
    timer = window.setTimeout(checkUpdates, 100)
  }
  onScopeDispose(() => {
    disposed = true
    window.clearTimeout(timer)
  })
  void refresh()
  return { history, error, refresh, runFinished }
}
