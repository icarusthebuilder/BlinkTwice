<script setup lang="ts">
import { computed } from 'vue'
import MetricCard from '../../components/MetricCard.vue'
import type { RatingSummary } from '../../api/ratings'

const props = defineProps<{ ratings: RatingSummary[] }>()
const openCount = computed(() => props.ratings.filter((rating) => rating.status === 'open').length)
const settledCount = computed(
  () => props.ratings.filter((rating) => rating.status === 'settled').length,
)
</script>

<template>
  <dl class="ratings-overview panel-reveal" aria-label="Forecast summary">
    <MetricCard label="Issued ratings" :value="ratings.length" tone="neutral" icon="pi-clone" />
    <MetricCard label="Active forecasts" :value="openCount" tone="mint" icon="pi-wave-pulse" />
    <MetricCard
      label="Settled forecasts"
      :value="settledCount"
      tone="yellow"
      icon="pi-check-circle"
    />
  </dl>
</template>
