<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Horizon } from '@receipts/contracts/receipts'
import HorizonPerformance from './HorizonPerformance.vue'

const route = useRoute()
const router = useRouter()
const horizon = computed<Horizon>(() => (route.query.horizon === '6' ? 6 : 24))
const horizons = [6, 24] as const
function selectHorizon(hours: Horizon): void {
  void router.replace({ query: { ...route.query, horizon: hours === 6 ? '6' : undefined } })
}
</script>

<template>
  <div class="track-report">
    <header class="report-header">
      <h1>Track record</h1>
      <div class="horizon-picker" role="group" aria-label="Forecast horizon">
        <span>Forecast horizon</span>
        <button
          v-for="hours in horizons"
          :key="hours"
          type="button"
          :aria-pressed="hours === horizon"
          @click="selectHorizon(hours)"
        >
          {{ hours }}h
        </button>
      </div>
      <RouterLink class="reviews-link" :to="{ name: 'reviews' }">
        Daily reviews <i class="pi pi-arrow-right" aria-hidden="true" />
      </RouterLink>
    </header>
    <HorizonPerformance :key="horizon" :horizon="horizon" />
  </div>
</template>
<style>
.track-report {
  color: var(--brand-ink);
  .report-header,
  .horizon-picker,
  .reviews-link {
    display: flex;
    align-items: center;
  }
  .report-header {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem;
    margin-block: 0.5rem 1.5rem;
  }
  .report-header h1 {
    flex: 1 1 12rem;
    margin: 0;
    font-weight: 570;
  }
  .horizon-picker {
    border-radius: 2rem;
    background: white;
    padding: 0.25rem;
    border: 1px solid var(--brand-border);
  }
  .horizon-picker span {
    padding-inline: 0.75rem;
    color: var(--brand-muted);
    font-weight: 600;
  }
  .horizon-picker button {
    background: transparent;
    color: inherit;
    border: 0;
    border-radius: 2rem;
    font: inherit;
    font-weight: 650;
    padding: 0.65rem 1rem;
    cursor: pointer;
  }
  .horizon-picker button:hover {
    background: var(--brand-canvas);
  }
  .horizon-picker button[aria-pressed='true'] {
    background: var(--brand-ink);
    color: white;
  }
  .report-summary,
  .report-tables {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--brand-gap);
  }
  .report-summary {
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  }
  .sample,
  .paired,
  .report-panel,
  .report-stats {
    border-radius: var(--brand-card-radius);
    background: var(--brand-surface);
    padding: clamp(1rem, 2.3vw, 2rem);
    border: 1px solid var(--brand-border);
  }
  .sample {
    background: var(--brand-mint);
    border-color: transparent;
  }
  .sample .mode {
    color: #184d39;
    margin: 0;
  }
  .sample h2 {
    font-size: clamp(1.95rem, 3.7vw, 3.7rem);
    letter-spacing: -0.055em;
    line-height: 1.02;
    max-width: 14ch;
    margin: 1.2rem 0 0.8rem;
  }
  .track-report p {
    margin: 0.35rem 0 0;
    color: var(--brand-muted);
    line-height: 1.4;
  }
  .sample p {
    color: #233f33;
  }
  .paired h3,
  .report-panel h2 {
    font-size: clamp(1.25rem, 2vw, 1.65rem);
    margin: 0;
    letter-spacing: -0.035em;
  }
  .score-pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 1.2rem 0;
    gap: 0.75rem;
  }
  .score-pair > div + div {
    border-left: 1px solid var(--brand-border);
    padding-left: 1rem;
  }
  .score-pair dt,
  .report-stats dt {
    color: var(--brand-muted);
    font-weight: 600;
  }
  .score-pair dd {
    font-size: clamp(1.8rem, 4.25vw, 4.2rem);
    line-height: 1.1;
    letter-spacing: -0.065em;
    font-weight: 550;
    overflow-wrap: anywhere;
  }
  .report-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: var(--brand-gap) 0;
    gap: 1rem;
  }
  .report-stats dd {
    margin-top: 0.25rem;
    font-size: clamp(1.05rem, 1.7vw, 1.45rem);
    font-weight: 650;
  }
  .report-panel table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    margin-top: 1rem;
  }
  .report-panel :is(td, th) {
    text-align: right;
    padding: 0.65rem 0.2rem;
    border-bottom: 1px solid var(--brand-border);
  }
  .report-panel th:first-child {
    text-align: left;
  }
  .report-panel thead th {
    color: var(--brand-muted);
    font-size: 0.85rem;
  }
  .report-panel tbody tr:last-child > * {
    border-bottom: 0;
  }
  .report-panel a {
    display: inline-block;
    padding-block: 0.25rem;
  }
  .reviews-link {
    width: fit-content;
    gap: 0.55rem;
    margin: 0;
    font-weight: 650;
  }
  @media (max-width: 850px) {
    .report-summary,
    .report-tables {
      grid-template-columns: minmax(0, 1fr);
    }
    .sample h2 {
      max-width: none;
    }
  }
  @media (max-width: 550px) {
    .report-stats {
      grid-template-columns: 1fr;
      gap: 0.6rem;
    }
    .report-stats > div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .report-stats dd {
      margin: 0;
      text-align: right;
    }
    .report-panel table {
      font-size: 0.86rem;
    }
    .report-header {
      margin-bottom: 1rem;
    }
  }
}
</style>
