import { ref, shallowRef } from 'vue'
import { ApiError } from '../../api/http'

export function useRatingRequest<T>(
  load: () => Promise<T>,
  failure: string,
  terminalErrors: Readonly<Record<number, string>> = {},
) {
  const result = shallowRef<T>()
  const error = ref('')
  const loading = ref(false)
  const canRetry = ref(true)
  async function refresh(): Promise<void> {
    if (loading.value) return
    loading.value = true
    error.value = ''
    canRetry.value = true
    result.value = undefined
    try {
      result.value = await load()
    } catch (cause) {
      const terminal = cause instanceof ApiError ? terminalErrors[cause.status] : undefined
      canRetry.value = terminal === undefined
      error.value =
        terminal ??
        (cause instanceof ApiError && cause.status === 404 ? 'Rating not found.' : failure)
    } finally {
      loading.value = false
    }
  }
  return { result, error, loading, refresh, canRetry }
}
