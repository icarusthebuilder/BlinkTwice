<script setup lang="ts">
import type { HorizonScorecard } from '@receipts/contracts/scorecard'
import { formatLoss } from '../track-record/format-loss'
import { percent } from '../../theme/format'

defineProps<{ horizons: HorizonScorecard[] }>()
const outcomes = [
  ['wins', 'BlinkTwice wins'],
  ['losses', 'GT wins'],
  ['ties', 'Ties'],
  ['missingBenchmark', 'Scored without GT'],
] as const
</script>
<template>
  <div class="horizon-pair">
    <section
      v-for="row in horizons"
      :key="row.horizon"
      class="horizon"
      :aria-label="row.horizon + ' hours'"
    >
      <h2>{{ row.horizon }} hours</h2>
      <p class="sample">
        <strong>{{ row.scored }} of {{ row.total }}</strong> receipts scored
      </p>
      <p>{{ row.pending }} pending · {{ row.unresolved }} unresolved</p>
      <div class="loss">
        <span>Mean Brier loss <small>Lower is better</small></span>
        <strong>{{ row.meanBrier === null ? 'Unavailable' : formatLoss(row.meanBrier) }}</strong>
      </div>
    </section>
  </div>
  <section class="comparison">
    <h2 id="comparison-title">Benchmark comparison</h2>
    <p>Accuracy is the share of correct calls among scored receipts with a GT benchmark.</p>
    <table aria-labelledby="comparison-title">
      <thead>
        <tr>
          <th scope="col">Measure</th>
          <th v-for="row in horizons" :key="row.horizon" scope="col">{{ row.horizon }}h</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Matched receipts</th>
          <td v-for="row in horizons" :key="row.horizon">{{ row.matched }}</td>
        </tr>
        <tr v-for="source in ['BlinkTwice', 'GT'] as const" :key="source">
          <th scope="row">{{ source }} accuracy</th>
          <td v-for="row in horizons" :key="row.horizon">
            <template v-if="source === 'BlinkTwice' && row.agentAccuracy !== null"
              >{{ percent(row.agentAccuracy) }}
              <small>{{ row.agentCorrect }}/{{ row.matched }} correct</small></template
            >
            <template v-else-if="source === 'GT' && row.benchmarkAccuracy !== null"
              >{{ percent(row.benchmarkAccuracy) }}
              <small>{{ row.benchmarkCorrect }}/{{ row.matched }} correct</small></template
            >
            <template v-else>Unavailable</template>
          </td>
        </tr>
        <tr v-for="[field, label] in outcomes" :key="field">
          <th scope="row">{{ label }}</th>
          <td v-for="row in horizons" :key="row.horizon">{{ row[field] }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
<style scoped>
.horizon-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--brand-gap);
}
.horizon,
.comparison {
  padding: clamp(1rem, 2.3vw, 2rem);
  border-radius: var(--brand-card-radius);
  color: var(--brand-ink);
}
.horizon {
  background: var(--brand-mint);
}
.horizon + .horizon {
  background: var(--brand-yellow);
}
h2,
p {
  margin: 0;
}
.horizon h2 {
  font-size: 1rem;
}
.sample {
  margin: 0.95rem 0 0.2rem;
  font-weight: 600;
}
.sample strong {
  display: block;
  font-size: clamp(2rem, 4.2vw, 4rem);
  line-height: 1;
  letter-spacing: -0.06em;
  font-weight: 560;
}
.loss {
  border-top: 1px solid rgb(25 28 27 / 22%);
  margin-top: 1rem;
  padding-top: 0.7rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-weight: 650;
}
.loss strong {
  font-size: clamp(1.1rem, 2.6vw, 2rem);
  letter-spacing: -0.04em;
}
small {
  margin: 0;
  font-weight: 500;
}
.loss small {
  color: inherit;
}
.comparison {
  margin-top: var(--brand-gap);
  background: var(--brand-surface);
  border: 1px solid var(--brand-border);
}
.comparison p {
  margin: 0.4rem 0 1rem;
  color: var(--brand-muted);
}
table {
  border-collapse: collapse;
  width: 100%;
  table-layout: fixed;
}
th,
td {
  padding: 0.55rem 0.3rem;
  text-align: right;
  overflow-wrap: anywhere;
  border-bottom: 1px solid var(--brand-border);
}
th:first-child {
  width: 45%;
  text-align: left;
}
thead th {
  color: var(--brand-muted);
}
tbody th {
  font-weight: 550;
}
tbody tr:last-child > * {
  border: 0;
}
@media (max-width: 600px) {
  .horizon {
    padding: 0.9rem;
  }
  .loss {
    display: block;
  }
  .loss strong {
    display: block;
    margin-top: 0.35rem;
  }
  .horizon p {
    line-height: 1.35;
  }
  .sample strong {
    font-size: 1.95rem;
  }
}
</style>
