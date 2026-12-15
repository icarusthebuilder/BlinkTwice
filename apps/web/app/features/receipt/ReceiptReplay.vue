<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import CloseChart from './CloseChart.vue'
import type { ReceiptDetail } from '../../api/receipts'
import ResolutionDetails from './ResolutionDetails.vue'
import SettlementDetails from './SettlementDetails.vue'
defineProps<{ entry: ReceiptDetail }>()
const reveal = ref(false)
</script>
<template>
  <div class="replay-controls">
    <div>
      <h2>Blind replay</h2>
      <p>Compare the original forecast with the recorded outcomes.</p>
    </div>
    <Button
      @click="reveal = !reveal"
      :label="reveal ? 'Hide results' : 'Reveal outcomes'"
      :icon="reveal ? 'pi pi-eye-slash' : 'pi pi-eye'"
      :aria-expanded="reveal"
      aria-controls="receipt-outcomes"
    />
  </div>
  <div id="receipt-outcomes" :hidden="!reveal">
    <template v-if="reveal">
      <p v-if="!entry.results.length">Awaiting resolution.</p>
      <section v-for="r in entry.results" :key="r.horizon" class="result">
        <h3>{{ r.horizon }}h · {{ r.outcome }}</h3>
        <p>Against GT Score: {{ r.match }} · Brier score {{ r.brier?.toFixed(3) ?? 'unscored' }}</p>
        <ResolutionDetails :result="r" />
        <CloseChart
          v-if="entry.start !== null && r.candles.length"
          :candles="r.candles"
          :start="entry.start"
          :hours="r.horizon"
          :reference="entry.receipt.reference[1]"
        />
        <details>
          <summary>Settlement candles ({{ r.candles.length }})</summary>
          <pre>{{ r.source + '\n' }}{{ JSON.stringify(r.candles) }}</pre>
        </details>
      </section>
      <SettlementDetails :entry="entry" />
    </template>
  </div>
</template>
<style scoped>
.replay-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}
.replay-controls p {
  margin: 0.25rem 0 0;
  color: var(--brand-muted);
}
.result {
  border-block-start: 1px solid var(--brand-border);
  margin-top: 1.3rem;
  padding-top: 0.25rem;
}
</style>
