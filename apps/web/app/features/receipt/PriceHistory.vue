<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Candle } from '@receipts/contracts/receipts'
import { date } from '../../theme/format'
import { priceUsd } from './price-format'
const props = defineProps<{ candles: Candle[] }>()
const page = ref(0)
const size = 12
const pages = computed(() => Math.ceil(props.candles.length / size))
const offset = computed(() => Math.max(0, Math.min(page.value, pages.value - 1)) * size)
</script>
<template>
  <p v-if="!candles.length">No five-minute closing prices were recorded.</p>
  <details v-else>
    <summary>
      {{ candles.length }} five-minute {{ candles.length === 1 ? 'price' : 'prices' }} recorded
    </summary>
    <table>
      <thead>
        <tr>
          <th scope="col">Interval start (UTC)</th>
          <th scope="col">Closing price (USD)</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="[time, price] in candles.slice(offset, offset + size)" :key="time">
          <td>{{ date(time).replace(' UTC', '') }}</td>
          <td>{{ priceUsd(price) }}</td>
        </tr>
      </tbody>
    </table>
    <div v-if="pages > 1" class="paging">
      <button type="button" :disabled="offset === 0" @click="page--">Previous</button>
      <span aria-live="polite">Page {{ offset / size + 1 }} of {{ pages }}</span>
      <button type="button" :disabled="offset + size >= candles.length" @click="page++">
        Next
      </button>
    </div>
  </details>
</template>
<style scoped>
table {
  width: 100%;
  border-collapse: collapse;
  margin-block: 0.75rem;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 0.5rem;
  text-align: left;
  border-bottom: 1px solid var(--brand-border);
}
th:last-child,
td:last-child {
  text-align: right;
}
.paging {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.paging button {
  font: inherit;
  border: 1px solid var(--brand-border);
  background: white;
  border-radius: 1rem;
  padding: 0.35rem 0.8rem;
  cursor: pointer;
}
</style>
