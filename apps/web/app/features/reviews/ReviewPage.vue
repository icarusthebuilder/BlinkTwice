<script setup lang="ts">
import { readReview } from '../../api/reviews'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { date } from '../../theme/format'
import { useRatingRequest } from '../ratings/useRatingRequest'
import ReviewResults from './ReviewResults.vue'
const props = defineProps<{ day: string }>()
const {
  result: review,
  error,
  canRetry,
  refresh,
} = useRatingRequest(() => readReview(props.day), 'Could not load this review.', {
  400: 'Invalid review date.',
  404: 'Daily review not found.',
})
void refresh()
</script>
<template>
  <RouterLink :to="{ name: 'reviews' }">All daily reviews</RouterLink>
  <DataState v-if="error" kind="error" :message="error" :retry="canRetry" @retry="refresh" />
  <DataState v-else-if="!review" kind="loading" message="Loading review…" />
  <section v-else class="sheet review-detail">
    <h1>Daily review · {{ review.body.day }}</h1>
    <ModeIndicator :mode="review.body.mode" />
    <p>
      Forecast horizons due on {{ review.body.day }} UTC. Snapshot recorded
      {{ date(review.body.snapshotAt) }}.
    </p>
    <h2>Horizon summary</h2>
    <p>Lower Brier loss wins. Both means use the same scored forecasts.</p>
    <div class="grid">
      <article v-for="summary in review.body.summaries" :key="summary.horizon">
        <h3>{{ summary.horizon }}h</h3>
        <p>
          {{ summary.scored }} scored · {{ summary.wins }} wins · {{ summary.ties }} ties ·
          {{ summary.losses }} losses
        </p>
        <p>{{ summary.pending }} pending · {{ summary.unresolved }} unresolved</p>
        <dl>
          <dt>BlinkTwice mean Brier</dt>
          <dd>{{ summary.meanAgentBrier ?? '—' }}</dd>
          <dt>GT mean Brier</dt>
          <dd>{{ summary.meanBenchmarkBrier ?? '—' }}</dd>
        </dl>
      </article>
    </div>
    <ReviewResults :results="review.body.results" />
    <h2>Publication</h2>
    <p>
      Review hash <code>{{ review.hash }}</code>
    </p>
    <p v-if="!review.signature">Awaiting publication</p>
    <p v-else-if="review.mode === 'demo'">
      Simulated signature <code>{{ review.signature }}</code>
    </p>
    <a v-else :href="'https://explorer.solana.com/tx/' + encodeURIComponent(review.signature)"
      >View publication on Solana Explorer</a
    >
  </section>
</template>
<style scoped>
.review-detail {
  overflow-wrap: anywhere;
}
</style>
