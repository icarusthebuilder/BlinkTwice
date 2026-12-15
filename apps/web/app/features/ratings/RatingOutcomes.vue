<script setup lang="ts">
import { ref, watchPostEffect } from 'vue'
import { useRoute } from 'vue-router'
import type { RatingDetail } from '../../api/ratings'
import HorizonOutcome from './HorizonOutcome.vue'
defineProps<{ detail: RatingDetail }>()
const route = useRoute()
const panels = ref<HTMLElement>()
watchPostEffect(() => {
  const horizon = route.query.horizon
  if (horizon === '6' || horizon === '24')
    panels.value?.querySelector<HTMLElement>(`[data-horizon="${horizon}"]`)?.focus()
})
</script>
<template>
  <h2>Outcomes and payouts</h2>
  <div ref="panels" class="outcome-list">
    <HorizonOutcome v-for="h in detail.horizons" :key="h.horizon" :horizon="h" :detail="detail" />
  </div>
</template>
<style scoped>
.outcome-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: var(--brand-gap);
  margin-top: 1rem;
}
@media (max-width: 700px) {
  .outcome-list {
    grid-template-columns: 1fr;
  }
}
</style>
