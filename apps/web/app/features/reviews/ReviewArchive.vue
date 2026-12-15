<script setup lang="ts">
import { computed } from 'vue'
import '../../theme/ratings-home.css'
import { readReviewDays } from '../../api/reviews'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { useRatingRequest } from '../ratings/useRatingRequest'

const { result, error, refresh } = useRatingRequest(readReviewDays, 'Could not load daily reviews.')
void refresh()

const monthFormat = new Intl.DateTimeFormat('en', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const weekdayFormat = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' })
const months = computed(() => {
  const groups = new Map<string, { day: string; date: string; weekday: string }[]>()
  for (const day of result.value?.days ?? []) {
    const instant = new Date(day + 'T00:00:00Z')
    const month = monthFormat.format(instant)
    const reviews = groups.get(month) ?? []
    reviews.push({ day, date: dayFormat.format(instant), weekday: weekdayFormat.format(instant) })
    groups.set(month, reviews)
  }
  return groups
})
</script>

<template>
  <div class="review-archive">
    <RouterLink class="archive-back" :to="{ name: 'track-record' }">
      <i class="pi pi-arrow-left" aria-hidden="true" /> Track record
    </RouterLink>
    <div class="archive-layout">
      <header class="archive-intro">
        <h1>Daily reviews</h1>
        <p>Each report covers forecast horizons due on that UTC day.</p>
        <ModeIndicator v-if="result" :mode="result.mode" />
      </header>
      <div class="archive-months">
        <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
        <DataState v-else-if="!result" kind="loading" message="Loading daily reviews…" />
        <div v-else-if="!months.size" class="archive-panel archive-empty" role="status">
          <h2>No daily reviews recorded yet.</h2>
          <p>Dates appear here when the first daily report is recorded.</p>
        </div>
        <section v-for="[month, reviews] in months" v-else :key="month" class="archive-panel">
          <h2>{{ month }}</h2>
          <ul>
            <li v-for="review in reviews" :key="review.day">
              <RouterLink
                class="review-link"
                :to="{ name: 'review', params: { day: review.day } }"
                :aria-label="`Open ${review.date} report (${review.day} UTC)`"
              >
                <time :datetime="review.day">{{ review.date }}</time>
                <span class="weekday">{{ review.weekday }}</span>
                <i class="pi pi-arrow-right" aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.archive-back,
.review-link {
  display: flex;
  align-items: center;
  text-decoration: none;
  color: var(--brand-ink);
}
.archive-back {
  width: fit-content;
  gap: 0.6rem;
  min-height: 44px;
  margin-bottom: 0.5rem;
  font-weight: 650;
}
.archive-back:hover {
  text-decoration: underline;
}
.archive-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  align-items: start;
  gap: var(--brand-gap);
}
.archive-intro,
.archive-panel {
  padding: clamp(1.25rem, 2.7vw, 2.5rem);
  border-radius: var(--brand-card-radius);
}
.archive-intro {
  background: var(--brand-mint);
}
.archive-intro h1 {
  font-weight: 550;
}
.archive-intro p,
.archive-empty p {
  margin: 0;
  max-width: 36ch;
}
.archive-intro .mode {
  display: block;
  margin: 1.4rem 0 0;
  max-width: none;
  color: #184d39;
}
.archive-months {
  display: grid;
  gap: var(--brand-gap);
}
.archive-panel {
  background: var(--brand-surface);
  border: 1px solid var(--brand-border);
}
.archive-panel h2 {
  margin: 0 0 0.8rem;
  font-size: clamp(1.35rem, 2vw, 1.8rem);
  letter-spacing: -0.035em;
}
.archive-panel ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.archive-panel li {
  border-top: 1px solid var(--brand-border);
}
.review-link {
  gap: 0.8rem;
  min-height: 3.65rem;
  padding-inline: 0.35rem;
  border-radius: 0.3rem;
}
.review-link time {
  font-size: 1.15rem;
  font-weight: 650;
}
.weekday {
  color: var(--brand-muted);
}
.review-link i {
  margin-left: auto;
  border-radius: 50%;
  padding: 0.55rem;
  background: var(--brand-canvas);
}
.review-link:is(:hover, :focus-visible) {
  background: var(--brand-canvas);
}
.review-link:is(:hover, :focus-visible) i {
  background: var(--brand-ink);
  color: white;
}
@media (max-width: 800px) {
  .archive-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
