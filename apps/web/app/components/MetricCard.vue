<script setup lang="ts">
import MetricCount from './MetricCount.vue'

defineProps<{
  label: string
  value: number | string
  tone: 'neutral' | 'mint' | 'yellow'
  icon?: string
}>()
</script>

<template>
  <div class="metric-card" :class="tone">
    <dt>{{ label }}</dt>
    <dd>
      <MetricCount v-if="typeof value === 'number'" :value="value" /><template v-else>{{
        value
      }}</template>
    </dd>
    <i v-if="icon" class="pi" :class="icon" aria-hidden="true" />
  </div>
</template>

<style scoped>
.metric-card {
  color: var(--brand-ink);
}
.metric-card i {
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
}
.metric-card {
  position: relative;
  padding: 1.2rem 1.6rem;
  border-radius: var(--brand-card-radius);
}
.metric-card dt {
  font-size: 0.92rem;
  font-weight: 600;
}
.metric-card dd {
  margin: 0.5rem 0 0;
  font-size: clamp(2rem, 3.4vw, 3.5rem);
  line-height: 1;
  letter-spacing: -0.06em;
}
.metric-card i {
  position: absolute;
  right: 1.3rem;
  bottom: 1.2rem;
  height: 2rem;
  width: 2rem;
  background: #ffffff70;
}
.neutral {
  background: var(--brand-surface);
}
.mint {
  background: var(--brand-mint);
}
.yellow {
  background: var(--brand-yellow);
}
@media (max-width: 700px) {
  .metric-card {
    padding: 1rem 0.7rem;
  }
  .metric-card dt {
    min-height: 2.4em;
    font-size: 0.83rem;
  }
  .metric-card i {
    display: none;
  }
}
</style>
