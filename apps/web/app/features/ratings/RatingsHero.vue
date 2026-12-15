<script setup lang="ts">
import Button from 'primevue/button'
defineEmits<{ browse: [] }>()
</script>

<template>
  <header class="forecast-cover">
    <div class="forecast-intro">
      <span class="cover-byline"><i class="pi pi-eye" aria-hidden="true" /> Forecast desk</span>
      <h1>Token risk<br />ratings.</h1>
      <p>
        Explore token collapse forecasts, inspect the evidence, and follow each call through
        settlement.
      </p>
      <Button unstyled class="browse-forecasts" @click="$emit('browse')">
        Browse ratings <i class="pi pi-arrow-down" aria-hidden="true" />
      </Button>
    </div>
    <RouterLink class="record-cover" to="/track-record" aria-label="Compare all committed ratings">
      <div class="record-robot" aria-hidden="true">
        <img src="/brand/robot-observe.webp" alt="" fetchpriority="high" />
        <img class="robot-blink" src="/brand/robot-blink.webp" alt="" />
      </div>
      <span class="record-icon" aria-hidden="true"><i class="pi pi-arrow-up-right" /></span>
      <div class="record-caption">
        <span>Forecast performance</span>
        <h2>Track record</h2>
      </div>
    </RouterLink>
  </header>
</template>
