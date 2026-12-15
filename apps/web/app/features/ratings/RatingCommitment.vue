<script setup lang="ts">
import Button from 'primevue/button'
import type { RatingDetail } from '../../api/ratings'
import { verifyRating } from '../../api/ratings'
import { date } from '../../theme/format'
import { commitmentLabel } from './rating-format'
import { useRatingRequest } from './useRatingRequest'
const props = defineProps<{ detail: RatingDetail }>()
const proof = useRatingRequest(
  () => verifyRating(props.detail.id),
  'Verification unavailable. Retry to check the commitment.',
)
</script>
<template>
  <section class="detail-panel">
    <h2>Commitment</h2>
    <p>
      {{ commitmentLabel(detail.status, detail.mode)
      }}<span v-if="detail.start"> · {{ date(detail.start) }}</span
      ><span v-if="detail.reason"> · {{ detail.reason }}</span>
    </p>
    <details>
      <summary>Receipt hash and transaction</summary>
      <p>Method {{ detail.receipt.version }}</p>
      <p>
        Mint <code>{{ detail.receipt.mint }}</code>
      </p>
      <p>
        Pool <code>{{ detail.receipt.pool }}</code>
      </p>
      <p>
        SHA-256 <code>{{ detail.id }}</code>
      </p>
      <p v-if="detail.signature">
        {{ detail.mode === 'demo' ? 'Simulated signature' : 'Mainnet signature' }}
        <code>{{ detail.signature }}</code>
      </p>
    </details>
    <Button label="Verify commitment" :loading="proof.loading.value" @click="proof.refresh" />
    <p v-if="proof.error.value" role="alert">{{ proof.error.value }}</p>
    <div v-if="proof.result.value" role="status">
      <p>
        {{
          proof.result.value.content
            ? 'Receipt and cited rating match their hashes.'
            : 'Receipt integrity check failed.'
        }}
      </p>
      <p>
        {{
          detail.mode === 'demo'
            ? proof.result.value.simulated
              ? 'Simulated memo verified locally.'
              : 'Simulated memo unverified.'
            : proof.result.value.onchain === true
              ? 'Mainnet memo verified.'
              : proof.result.value.onchain === false
                ? 'Mainnet memo mismatch.'
                : 'Mainnet commitment unverified.'
        }}
        {{ proof.result.value.reason }}
      </p>
    </div>
  </section>
</template>
