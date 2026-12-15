<script setup lang="ts">
import { ref } from 'vue'
import '../../theme/ratings-home.css'
import RatingForecast from './RatingForecast.vue'
import RatingCommitment from './RatingCommitment.vue'
import { readRating } from '../../api/ratings'
import DataState from '../../components/DataState.vue'
import RatingEvidence from './RatingEvidence.vue'
import RatingOutcomes from './RatingOutcomes.vue'
import RatingClaimPanel from './RatingClaimPanel.vue'
import { useRatingClaim } from './useRatingClaim'
import { useRatingRequest } from './useRatingRequest'
const props = defineProps<{ id: string }>()
const {
  result: detail,
  error,
  refresh,
} = useRatingRequest(() => readRating(props.id), 'Could not load rating.')
const evidence = ref<HTMLElement>()
void refresh()
const { open, busy, confirmation, error: claimError, claim } = useRatingClaim(detail)
</script>
<template>
  <RouterLink :to="{ name: 'ratings' }">All ratings</RouterLink>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!detail" kind="loading" message="Loading rating…" />
  <div v-else class="rating-detail">
    <RatingForecast :detail="detail" @inspect="evidence?.focus()" />
    <section ref="evidence" tabindex="-1" aria-label="Forecast evidence" class="detail-panel">
      <RatingEvidence :analyst="detail.analyst" />
    </section>
    <section class="detail-panel"><RatingOutcomes :detail="detail" /></section>
    <div class="receipt-panels">
      <RatingCommitment :detail="detail" />
      <RatingClaimPanel
        class="detail-panel"
        :detail="detail"
        :open="open"
        :busy="busy"
        :confirmation="confirmation"
        :error="claimError"
        @claim="claim"
      />
    </div>
  </div>
</template>
<style scoped>
.rating-detail,
.receipt-panels {
  display: grid;
  gap: var(--brand-gap);
  margin-top: 1rem;
}
.receipt-panels {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
}
.rating-detail :deep(.detail-panel) {
  min-width: 0;
  padding: clamp(1.2rem, 3vw, 2.5rem);
  background: var(--brand-surface);
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
}
.rating-detail :deep(h2) {
  margin: 0;
  font-size: clamp(1.5rem, 2.8vw, 2.25rem);
}
.rating-detail :deep(.grid) {
  margin-bottom: 0;
}
.rating-detail :deep(.grid article) {
  background: var(--brand-canvas);
  border-color: var(--brand-border);
}
.rating-detail :deep(:focus) {
  scroll-margin-block: 1rem;
}
.detail-panel:focus {
  outline: 2px solid var(--brand-focus);
}
@media (max-width: 700px) {
  .receipt-panels {
    grid-template-columns: 1fr;
  }
}
</style>
