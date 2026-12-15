<script setup lang="ts">
import { computed, ref } from 'vue'
import Button from 'primevue/button'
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
  <h2>Receipt results</h2>
  <p v-if="!results.length">No horizons were due on this day.</p>
  <template v-else>
    <div role="group" aria-label="Review results filter">
      <Button
        v-for="filter in filters"
        :key="filter"
        :label="filter"
        :aria-pressed="selected === filter"
        :outlined="selected !== filter"
        @click="selected = filter"
      />
    </div>
    <p v-if="!visibleResults.length">No scored forecast lost to GT on this day.</p>
    <ul v-else class="activity-list">
      <li v-for="row in visibleResults" :key="row.receipt + ':' + row.horizon">
        <strong>{{ row.horizon }}h · {{ row.outcome }}</strong>
        <small>Due {{ date(row.due) }}</small>
        <p>BlinkTwice Brier {{ row.agentBrier ?? '—' }} · GT Brier {{ row.benchmarkBrier ?? '—' }}</p>
        <small
          >Receipt <code>{{ row.receipt }}</code></small
        >
        <small
          >Methodology used <code>{{ row.methodologyHash }}</code></small
        >
        <RouterLink
          :to="{ name: 'rating', params: { id: row.receipt }, query: { horizon: row.horizon } }"
          >Open receipt</RouterLink
        >
      </li>
    </ul>
  </template>
</template>
