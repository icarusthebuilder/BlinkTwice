<script setup lang="ts">
import type { TrackRecordResponse } from '@receipts/contracts/rating-api'
import { percent } from '../../theme/format'
import { formatLoss } from './format-loss'

defineProps<{ record: TrackRecordResponse }>()
const rate = (value: number | null): string => (value === null ? '—' : percent(value))
</script>
<template>
  <div class="report-tables">
    <section class="report-panel">
      <h2>Largest losses to GT</h2>
      <p v-if="!record.misses.length">
        {{
          record.counts.scored
            ? 'No scored forecast lost to GT at this horizon.'
            : 'No scored losses to compare yet.'
        }}
      </p>
      <table v-else aria-label="Largest losses to GT">
        <thead>
          <tr>
            <th scope="col">Receipt</th>
            <th scope="col">BlinkTwice</th>
            <th scope="col">GT</th>
            <th scope="col">Excess loss</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="miss in record.misses" :key="miss.id">
            <th scope="row">
              <RouterLink
                :to="{ name: 'rating', params: { id: miss.id } }"
                :aria-label="'Inspect receipt ' + miss.id"
                >{{ miss.id.slice(0, 8) }}</RouterLink
              >
            </th>
            <td>{{ formatLoss(miss.agent) }}</td>
            <td>{{ formatLoss(miss.benchmark) }}</td>
            <td>{{ formatLoss(miss.excess) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <section class="report-panel">
      <h2>Loss by commitment day</h2>
      <p v-if="!record.daily.length">No scored days yet.</p>
      <table v-else aria-label="Daily mean Brier loss">
        <thead>
          <tr>
            <th scope="col">UTC day</th>
            <th scope="col">Scored</th>
            <th scope="col">BlinkTwice</th>
            <th scope="col">GT</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="day in record.daily" :key="day.day">
            <th scope="row">{{ day.day }}</th>
            <td>{{ day.n }}</td>
            <td>{{ formatLoss(day.agent) }}</td>
            <td>{{ formatLoss(day.benchmark) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <section class="report-panel">
      <h2>Forecast calibration</h2>
      <p>
        Compare mean forecast probability with the share of pools that collapsed in each probability
        band.
      </p>
      <p v-if="!record.calibration.length">No calibration bands available.</p>
      <table v-else aria-label="Forecast calibration">
        <thead>
          <tr>
            <th scope="col">Band</th>
            <th scope="col">Scored</th>
            <th scope="col">Forecast</th>
            <th scope="col">Observed</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="bin in record.calibration" :key="bin.min">
            <th scope="row">{{ Math.round(bin.min * 100) }}–{{ Math.round(bin.max * 100) }}%</th>
            <td>{{ bin.n }}</td>
            <td>{{ rate(bin.meanProbability) }}</td>
            <td>
              {{ rate(bin.observed) }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
    <section class="report-panel">
      <h2>Outcomes by 24h risk grade</h2>
      <p v-if="!record.grades.length">No grade outcomes available.</p>
      <table v-else aria-label="Grade breakdown">
        <thead>
          <tr>
            <th scope="col">Grade</th>
            <th scope="col">Scored</th>
            <th scope="col">Collapsed</th>
            <th scope="col">Rate</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="group in record.grades" :key="group.grade">
            <th scope="row">{{ group.grade }}</th>
            <td>{{ group.n }}</td>
            <td>{{ group.collapsed }}</td>
            <td>{{ rate(group.observed) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>
