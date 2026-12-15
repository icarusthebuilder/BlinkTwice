<script setup lang="ts">
import type { Horizon } from '@receipts/contracts/receipts'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { readTrackRecord } from '../../api/track-record'
import { percent } from '../../theme/format'
import { useRatingRequest } from '../ratings/useRatingRequest'

const props = defineProps<{ horizon: Horizon }>()
const { result, error, refresh } = useRatingRequest(
  () => readTrackRecord(props.horizon),
  'Could not load the track record.',
)
const rate = (value: number | null): string => (value === null ? '—' : percent(value))
const loss = (value: number | null): string => (value === null ? '—' : String(value))
void refresh()
</script>
<template>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!result" kind="loading" message="Loading track record…" />
  <section v-else class="performance" :aria-label="horizon + 'h track record'">
    <p><ModeIndicator :mode="result.mode" /></p>
    <h2>
      {{ result.counts.scored }} of {{ result.counts.rated }} forecasts scored at {{ horizon }}h
    </h2>
    <p>{{ result.counts.pending }} pending · {{ result.counts.unresolved }} unresolved</p>
    <article aria-label="Paired Brier losses">
      <h3>Mean Brier loss</h3>
      <p>
        Lower is better. Both means use the same scored forecasts. BlinkTwice maps CoinGecko’s GT
        Score to a collapse probability.
      </p>
      <dl>
        <dt>BlinkTwice</dt>
        <dd>{{ loss(result.agent) }}</dd>
        <dt>GT benchmark</dt>
        <dd>{{ loss(result.benchmark) }}</dd>
        <dt>Skill vs benchmark</dt>
        <dd>{{ rate(result.skill) }}</dd>
        <dt>Wins / ties / losses</dt>
        <dd>
          {{ result.comparison.wins }} / {{ result.comparison.ties }} /
          {{ result.comparison.losses }}
        </dd>
        <dt>{{ result.mode === 'demo' ? 'Simulated payout' : 'Paid out' }}</dt>
        <dd>{{ (result.paidMicros / 1e6).toFixed(6) }} devnet USDC</dd>
      </dl>
    </article>
    <h2>Largest losses to GT</h2>
    <p v-if="!result.misses.length">No scored forecast lost to GT at this horizon.</p>
    <table v-else aria-label="Largest losses to GT">
      <thead>
        <tr>
          <th>Receipt</th>
          <th>BlinkTwice</th>
          <th>GT</th>
          <th>Excess loss</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="miss in result.misses" :key="miss.id">
          <th>
            <RouterLink
              :to="{ name: 'rating', params: { id: miss.id } }"
              :aria-label="'Inspect receipt ' + miss.id"
              >{{ miss.id.slice(0, 8) }}</RouterLink
            >
          </th>
          <td>{{ miss.agent }}</td>
          <td>{{ miss.benchmark }}</td>
          <td>{{ miss.excess }}</td>
        </tr>
      </tbody>
    </table>
    <h2>Loss by commitment day</h2>
    <p v-if="!result.daily.length">No scored days yet.</p>
    <table v-else aria-label="Daily mean Brier loss">
      <thead>
        <tr>
          <th>UTC day</th>
          <th>Scored</th>
          <th>BlinkTwice</th>
          <th>GT</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="day in result.daily" :key="day.day">
          <th>{{ day.day }}</th>
          <td>{{ day.n }}</td>
          <td>{{ loss(day.agent) }}</td>
          <td>{{ loss(day.benchmark) }}</td>
        </tr>
      </tbody>
    </table>
    <h2>Forecast calibration</h2>
    <p>
      Compare mean forecast probability with the share of pools that collapsed in each probability
      band.
    </p>
    <table aria-label="Forecast calibration">
      <thead>
        <tr>
          <th>Band</th>
          <th>Scored</th>
          <th>Forecast</th>
          <th>Observed</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="bin in result.calibration" :key="bin.min">
          <th>{{ bin.min * 100 }}–{{ bin.max * 100 }}%</th>
          <td>{{ bin.n }}</td>
          <td>{{ rate(bin.meanProbability) }}</td>
          <td>
            {{ rate(bin.observed) }}
            <meter
              v-if="bin.observed !== null"
              :value="bin.observed"
              min="0"
              max="1"
              aria-label="Observed collapse frequency"
            />
          </td>
        </tr>
      </tbody>
    </table>
    <h2>Outcomes by 24h risk grade</h2>
    <table aria-label="Grade breakdown">
      <thead>
        <tr>
          <th>Grade</th>
          <th>Scored</th>
          <th>Collapsed</th>
          <th>Rate</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="group in result.grades" :key="group.grade">
          <th>{{ group.grade }}</th>
          <td>{{ group.n }}</td>
          <td>{{ group.collapsed }}</td>
          <td>{{ rate(group.observed) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
<style scoped>
.performance {
  max-width: 52rem;
}
h3 {
  margin-top: 0;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 0.5rem 0.25rem;
  text-align: right;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
th:first-child {
  text-align: left;
}
meter {
  display: block;
  width: 4rem;
  margin-left: auto;
}
</style>
