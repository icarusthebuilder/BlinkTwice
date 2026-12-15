<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ReviewDetail } from '@receipts/contracts/rating-api'
import { date } from '../../theme/format'
const props = defineProps<{ results: ReviewDetail['body']['results'] }>()
const filters = ['All results', 'Losses to GT'] as const
const selected = ref<(typeof filters)[number]>('All results')
const visibleResults = computed(() =>
  selected.value === 'All results'
    ? props.results
    : props.results.filter(
        (row) =>
          row.agentBrier !== null &&
          row.benchmarkBrier !== null &&
          row.agentBrier > row.benchmarkBrier,
      ),
)
</script>
<template>
  <section class="results">
    <header>
      <h2>Receipt results</h2>
      <div v-if="results.length" class="filters" role="group" aria-label="Review results filter">
        <button
          v-for="filter in filters"
          :key="filter"
          type="button"
          :aria-pressed="selected === filter"
          @click="selected = filter"
        >
          {{ filter }}
        </button>
      </div>
    </header>
    <p v-if="!results.length">No horizons were due on this day.</p>
    <p v-else-if="!visibleResults.length" role="status">
      No scored forecast lost to GT on this day.
    </p>
    <ul v-else>
      <li v-for="row in visibleResults" :key="row.receipt + ':' + row.horizon">
        <div class="reading">
          <div>
            <h3>{{ row.horizon }}h · {{ row.outcome }}</h3>
            <small>Due {{ date(row.due) }}</small>
          </div>
          <p>
            BlinkTwice Brier <strong>{{ row.agentBrier ?? '—' }}</strong> · GT Brier
            <strong>{{ row.benchmarkBrier ?? '—' }}</strong>
          </p>
          <RouterLink
            :to="{ name: 'rating', params: { id: row.receipt }, query: { horizon: row.horizon } }"
            >Open receipt <i class="pi pi-arrow-right" aria-hidden="true"
          /></RouterLink>
        </div>
        <dl>
          <div>
            <dt>Receipt</dt>
            <dd>
              <code>{{ row.receipt }}</code>
            </dd>
          </div>
          <div>
            <dt>Methodology used</dt>
            <dd>
              <code>{{ row.methodologyHash }}</code>
            </dd>
          </div>
        </dl>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.results header,
.reading,
.filters,
.reading a {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.results header,
.reading {
  justify-content: space-between;
}
.results header {
  margin-bottom: 1rem;
}
.results h2 {
  margin: 0;
  font-size: clamp(1.55rem, 2.5vw, 2rem);
  letter-spacing: -0.035em;
}
.filters {
  gap: 0.25rem;
}
.filters button,
.reading a {
  min-height: 44px;
  border-radius: 2rem;
  color: var(--brand-ink);
  font: inherit;
  font-weight: 650;
}
.filters button {
  padding: 0.55rem 1rem;
  border: 1px solid var(--brand-border);
  background: var(--brand-surface);
  cursor: pointer;
}
.filters button[aria-pressed='true'] {
  background: var(--brand-ink);
  color: white;
}
.results ul {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
}
.results li {
  padding: clamp(1rem, 2vw, 1.75rem);
}
.results li + li,
.results dl {
  border-top: 1px solid var(--brand-border);
}
.reading h3,
.reading p {
  margin: 0;
}
.reading small,
.results dt {
  color: var(--brand-muted);
}
.reading a {
  text-decoration: none;
}
.reading a:hover {
  text-decoration: underline;
}
.reading a i {
  padding: 0.5rem;
  border-radius: 50%;
  background: var(--brand-canvas);
}
.results dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.8rem;
  margin: 0.75rem 0 0;
  padding-top: 0.65rem;
  font-size: 0.85rem;
}
.results dd {
  margin: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 720px) {
  .reading {
    align-items: start;
    flex-direction: column;
    gap: 0.35rem;
  }
  .results dl {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
