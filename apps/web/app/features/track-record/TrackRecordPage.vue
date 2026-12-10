<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import type { Horizon } from '@receipts/contracts/receipts'
import HorizonPerformance from './HorizonPerformance.vue'

const horizon = ref<Horizon>(24)
const horizons = [6, 24] as const
</script>
<template>
  <h1>Track record</h1>
  <p><RouterLink :to="{ name: 'reviews' }">Daily reviews</RouterLink></p>
  <p class="intro">How did committed forecasts perform against the GT benchmark?</p>
  <div role="group" aria-label="Forecast horizon">
    <Button
      v-for="hours in horizons"
      :key="hours"
      :label="hours + 'h'"
      :outlined="hours !== horizon"
      :aria-pressed="hours === horizon"
      @click="horizon = hours"
    />
  </div>
  <HorizonPerformance :key="horizon" :horizon="horizon" />
</template>
