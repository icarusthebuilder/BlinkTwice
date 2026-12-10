import { shallowRef, ref, readonly, onScopeDispose, watch, type Ref } from 'vue'
import { readLedger, type LedgerFeed } from '../../api/ledger'
export function useLedgerFeed(poll: Ref<boolean>) {
  const feed = shallowRef<LedgerFeed>()
  const error = ref('')
  let current: AbortController | undefined
  async function refresh(): Promise<void> {
    if (current) return
    const controller = new AbortController()
    current = controller
    try {
      const result = await readLedger(controller.signal)
      if (!controller.signal.aborted) {
        feed.value = result
        error.value = ''
      }
    } catch {
      if (!controller.signal.aborted) error.value = 'Could not load the ledger.'
    } finally {
      if (current === controller) current = undefined
    }
  }
  watch(
    poll,
    (active, _, cleanup) => {
      if (!active) return
      void refresh()
      const timer = window.setInterval(refresh, 60000)
      cleanup(() => {
        clearInterval(timer)
        current?.abort()
        current = undefined
      })
    },
    { immediate: true },
  )
  onScopeDispose(() => current?.abort())
  return {
    feed: readonly(feed) as Readonly<Ref<LedgerFeed | undefined>>,
    error: readonly(error),
    refresh,
  }
}
