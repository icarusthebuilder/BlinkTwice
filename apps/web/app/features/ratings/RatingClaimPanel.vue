<script setup lang="ts">
import Button from 'primevue/button'
import type { RatingDetail } from '../../api/ratings'
import { usdc } from './rating-format'

defineProps<{
  detail: RatingDetail
  open: boolean
  busy: boolean
  confirmation: string
  error: string
}>()
defineEmits<{ claim: [] }>()
</script>
<template>
  <section aria-labelledby="claim-title">
    <h2 id="claim-title">Claim this rating</h2>
    <p>
      Stake per horizon: {{ usdc(detail.receipt.stakeMicrosPerHorizon) }}. One free wallet message
      signature covers both the 6h and 24h outcomes.
    </p>
    <p v-if="detail.claimDeadline !== null">
      Claim deadline:
      {{
        new Date(detail.claimDeadline * 1000)
          .toISOString()
          .replace('T', ' ')
          .replace('.000Z', ' UTC')
      }}
    </p>
    <p v-if="detail.mode === 'demo'">Simulated rating. Claims are read-only in this demo.</p>
    <p v-else-if="confirmation" role="status">
      Claim registered for <code>{{ confirmation }}</code>.
    </p>
    <Button
      v-else-if="open"
      label="Sign claim"
      :loading="busy"
      :disabled="busy"
      @click="$emit('claim')"
    />
    <p v-else>Claims are closed for this rating.</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
