import { computed, onScopeDispose, ref, type Ref } from 'vue'
import { ApiError } from '../../api/http'
import { submitRatingClaim, type RatingDetail } from '../../api/ratings'
import { signClaim } from '../../wallet/signClaim'

const seconds = (): number => Math.floor(Date.now() / 1000)

function windowIsOpen(detail: RatingDetail, at: number): boolean {
  return (
    detail.mode === 'live' &&
    detail.status === 'open' &&
    detail.start !== null &&
    detail.start <= at &&
    detail.claimDeadline !== null &&
    at < detail.claimDeadline
  )
}

const apiMessages: Record<string, string> = {
  CLAIM_WINDOW_CLOSED: 'The claim window has closed.',
  DAILY_LIMIT: 'This wallet has reached its daily claim limit.',
  BAD_SIGNATURE: 'The server could not verify the wallet signature.',
  UNKNOWN_RATING: 'This rating is unavailable.',
  LIVE_REQUIRED: 'Claims are available on live ratings only.',
}

export function useRatingClaim(detail: Ref<RatingDetail | undefined>) {
  const now = ref(seconds())
  const busy = ref(false)
  const confirmation = ref('')
  const error = ref('')
  const serverClosed = ref(false)
  let active = true
  const timer = window.setInterval(() => {
    now.value = seconds()
  }, 1000)
  onScopeDispose(() => {
    active = false
    window.clearInterval(timer)
  })
  const open = computed(
    () => !!detail.value && !serverClosed.value && windowIsOpen(detail.value, now.value),
  )

  async function claim(): Promise<void> {
    const rating = detail.value
    if (
      busy.value ||
      confirmation.value ||
      !rating ||
      !open.value ||
      !windowIsOpen(rating, seconds())
    )
      return
    busy.value = true
    error.value = ''
    try {
      const signed = await signClaim(rating.id)
      if (!active || detail.value?.id !== rating.id || !windowIsOpen(rating, seconds())) return
      try {
        await submitRatingClaim(rating.id, signed)
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.message === 'ALREADY_CLAIMED')) throw cause
      }
      confirmation.value = signed.wallet
    } catch (cause) {
      if (cause instanceof ApiError) {
        serverClosed.value = cause.message === 'CLAIM_WINDOW_CLOSED'
        error.value = apiMessages[cause.message] ?? 'Could not confirm the claim. Retry to check.'
      } else {
        error.value =
          cause instanceof Error && !(cause instanceof TypeError)
            ? cause.message
            : 'Could not confirm the claim. Retry to check.'
      }
    } finally {
      busy.value = false
    }
  }
  return { open, busy, confirmation, error, claim }
}
