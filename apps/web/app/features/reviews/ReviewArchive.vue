<script setup lang="ts">
import { readReviewDays } from '../../api/reviews'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { useRatingRequest } from '../ratings/useRatingRequest'
const { result, error, refresh } = useRatingRequest(readReviewDays, 'Could not load daily reviews.')
void refresh()
</script>
<template>
  <RouterLink :to="{ name: 'track-record' }">Track record</RouterLink>
  <h1>Daily reviews</h1>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!result" kind="loading" message="Loading daily reviews…" />
  <template v-else>
    <ModeIndicator :mode="result.mode" />
    <p>Each snapshot covers forecast horizons due on that UTC day.</p>
    <ul v-if="result.days.length" class="activity-list">
      <li v-for="day in result.days" :key="day">
        <RouterLink :to="{ name: 'review', params: { day } }">{{ day }} UTC</RouterLink>
      </li>
    </ul>
    <DataState v-else kind="empty" message="No daily reviews recorded yet." />
  </template>
</template>
