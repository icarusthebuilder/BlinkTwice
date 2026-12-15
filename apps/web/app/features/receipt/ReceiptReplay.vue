<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import PriceHistory from './PriceHistory.vue'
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
        <p v-if="r.outcome === 'collapse'">
          Two consecutive five-minute closes reached the collapse threshold.
        </p>
        <p v-else-if="r.outcome === 'survived'">
          The recorded prices did not meet the two-close collapse rule.
        </p>
        <p v-else>The available prices could not establish an outcome for this window.</p>
        <ResolutionDetails :result="r" />
        <CloseChart
          v-if="entry.start !== null && r.candles.length"
          :candles="r.candles"
          :start="entry.start"
          :hours="r.horizon"
          :reference="entry.receipt.reference[1]"
        />
        <PriceHistory :candles="r.candles" />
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
