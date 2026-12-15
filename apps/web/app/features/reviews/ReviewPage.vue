<script setup lang="ts">
import '../../theme/ratings-home.css'
import { formatLoss } from '../track-record/format-loss'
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
const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
void refresh()
</script>
<template>
  <RouterLink class="archive-back" :to="{ name: 'reviews' }"
    ><i class="pi pi-arrow-left" aria-hidden="true" /> All daily reviews</RouterLink
  >
  <DataState v-if="error" kind="error" :message="error" :retry="canRetry" @retry="refresh" />
  <DataState v-else-if="!review" kind="loading" message="Loading review…" />
  <div v-else class="daily-review">
    <header class="review-cover">
      <div>
        <span class="report-label"
          ><i class="pi pi-calendar" aria-hidden="true" /> Daily review</span
        >
        <h1>
          <time :datetime="review.body.day">{{
            dayFormat.format(new Date(review.body.day + 'T00:00:00Z'))
          }}</time>
        </h1>
        <p>Forecast horizons due on this UTC day.</p>
      </div>
      <div class="snapshot">
        <ModeIndicator :mode="review.body.mode" />
        <p>
          Snapshot recorded<br /><strong>{{ date(review.body.snapshotAt) }}</strong>
        </p>
      </div>
    </header>
    <section>
      <h2>Horizon summary</h2>
      <p class="guide">
        Lower Brier loss wins. Both means use the same scored forecasts. A dash means unavailable.
      </p>
      <div class="horizon-grid">
        <section class="horizon" v-for="summary in review.body.summaries" :key="summary.horizon">
          <h3>{{ summary.horizon }}h horizon</h3>
          <p class="sample">
            <strong>{{ summary.scored }}</strong> scored
          </p>
          <p>{{ summary.pending }} pending · {{ summary.unresolved }} unresolved</p>
          <p class="outcomes">
            {{ summary.wins }} {{ summary.wins === 1 ? 'win' : 'wins' }} · {{ summary.ties }}
            {{ summary.ties === 1 ? 'tie' : 'ties' }} · {{ summary.losses }}
            {{ summary.losses === 1 ? 'loss' : 'losses' }} vs GT
          </p>
          <dl class="means">
            <div>
              <dt>BlinkTwice mean Brier</dt>
              <dd>{{ formatLoss(summary.meanAgentBrier) }}</dd>
            </div>
            <div>
              <dt>GT mean Brier</dt>
              <dd>{{ formatLoss(summary.meanBenchmarkBrier) }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </section>
    <ReviewResults :results="review.body.results" />
    <section class="publication">
      <h2>Publication</h2>
      <p v-if="!review.signature">Awaiting publication</p>
      <p v-else-if="review.mode === 'demo'">
        Simulated signature <code>{{ review.signature }}</code>
      </p>
      <a v-else :href="'https://explorer.solana.com/tx/' + encodeURIComponent(review.signature)"
        >View publication on Solana Explorer</a
      >
      <p>
        Review hash <code>{{ review.hash }}</code>
      </p>
    </section>
  </div>
</template>
<style scoped>
.archive-back,
.report-label {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  font-weight: 650;
}
.archive-back {
  min-height: 44px;
  color: var(--brand-ink);
  margin-bottom: 0.5rem;
  text-decoration: none;
}
.archive-back:hover {
  text-decoration: underline;
}
.daily-review {
  display: grid;
  gap: clamp(1.5rem, 3vw, 2.5rem);
  overflow-wrap: anywhere;
}
.daily-review h2 {
  margin: 0;
  font-size: clamp(1.55rem, 2.5vw, 2rem);
  letter-spacing: -0.035em;
}
.review-cover {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: end;
  gap: 1rem;
  padding: clamp(1.25rem, 3vw, 3rem);
  background: var(--brand-mint);
  border-radius: var(--brand-cover-radius);
}
.review-cover h1 {
  margin: 1rem 0 0.35rem;
  font-weight: 550;
}
.review-cover p,
.horizon p {
  margin: 0;
}
.snapshot .mode {
  color: #184d39;
  margin: 0;
}
.snapshot p {
  margin-top: 0.6rem;
}
.guide {
  margin: 0.25rem 0 1rem;
  color: var(--brand-muted);
}
.horizon-grid,
.means {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--brand-gap);
}
.horizon,
.publication {
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
  padding: clamp(1rem, 2vw, 1.75rem);
}
.horizon h3 {
  margin: 0 0 0.6rem;
}
.sample strong {
  font-size: clamp(2.5rem, 4vw, 3.6rem);
  font-weight: 550;
  line-height: 1;
  letter-spacing: -0.055em;
}
.horizon .outcomes {
  margin-top: 0.7rem;
  font-weight: 650;
}
.means {
  margin: 1rem 0 0;
  padding-top: 0.8rem;
  border-top: 1px solid var(--brand-border);
  font-variant-numeric: tabular-nums;
}
.means dt {
  color: var(--brand-muted);
}
.means dd {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 650;
}
.publication p {
  margin: 0.7rem 0 0;
}
.publication code {
  display: block;
  color: var(--brand-muted);
}
@media (max-width: 640px) {
  .horizon-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
