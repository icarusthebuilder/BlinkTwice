<script setup lang="ts">
import { readRating, verifyRating } from '../../api/ratings'
import { date, percent } from '../../theme/format'
import Button from 'primevue/button'
import RiskGrade from '../../components/RiskGrade.vue'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import RatingEvidence from './RatingEvidence.vue'
import RatingShare from './RatingShare.vue'
import RatingOutcomes from './RatingOutcomes.vue'
import RatingClaimPanel from './RatingClaimPanel.vue'
import { useRatingClaim } from './useRatingClaim'
import { useRatingRequest } from './useRatingRequest'
import { commitmentLabel } from './rating-format'
const props = defineProps<{ id: string }>()
const {
  result: detail,
  error,
  refresh,
} = useRatingRequest(() => readRating(props.id), 'Could not load rating.')
const proof = useRatingRequest(
  () => verifyRating(props.id),
  'Verification unavailable. Retry to check the commitment.',
)
void refresh()
const { open, busy, confirmation, error: claimError, claim } = useRatingClaim(detail)
</script>
<template>
  <RouterLink :to="{ name: 'ratings' }">All ratings</RouterLink>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!detail" kind="loading" message="Loading rating…" />
  <section v-else class="sheet rating-detail">
    <h1 class="optical-title">Collapse forecast</h1>
    <ModeIndicator :mode="detail.mode" />
    <p>
      Method {{ detail.receipt.version }} | Mint <code>{{ detail.receipt.mint }}</code>
      | Pool <code>{{ detail.receipt.pool }}</code>
    </p>
    <RiskGrade :grade="detail.analyst.rating.grade" />
    <div class="grid">
      <div
        v-for="(p, h) in { '6h': detail.analyst.rating.p6h, '24h': detail.analyst.rating.p24h }"
        :key="h"
      >
        <small>{{ h }} collapse probability</small><strong class="number">{{ percent(p) }}</strong>
      </div>
    </div>
    <RatingShare v-if="detail.status === 'open' || detail.status === 'settled'" :detail="detail" />
    <RatingEvidence :analyst="detail.analyst" />
    <h2>Commitment</h2>
    <p>
      {{ commitmentLabel(detail.status, detail.mode)
      }}<span v-if="detail.start"> · {{ date(detail.start) }}</span
      ><span v-if="detail.reason"> · {{ detail.reason }}</span>
    </p>
    <details>
      <summary>Receipt hash and transaction</summary>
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
    <RatingClaimPanel
      :detail="detail"
      :open="open"
      :busy="busy"
      :confirmation="confirmation"
      :error="claimError"
      @claim="claim"
    />
    <RatingOutcomes :detail="detail" />
  </section>
</template>
