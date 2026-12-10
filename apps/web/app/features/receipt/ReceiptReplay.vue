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
  <h2>Blind replay</h2>
  <Button @click="reveal = !reveal" :label="reveal ? 'Hide results' : 'Reveal outcomes'" />
  <template v-if="reveal"
    ><p v-if="!entry.results.length">Awaiting resolution.</p>
    <div v-for="r in entry.results" :key="r.horizon">
      <h3>{{ r.horizon }}h · {{ r.outcome }}</h3>
      <p>Against GT Score: {{ r.match }} · Brier score {{ r.brier?.toFixed(3) ?? 'unscored' }}</p>
      <ResolutionDetails :result="r" />
      <CloseChart
        :candles="r.candles"
        :start="entry.start!"
        :hours="r.horizon"
        :reference="entry.receipt.reference[1]"
      />
      <details>
        <summary>Settlement candles ({{ r.candles.length }})</summary>
        <pre>{{ r.source + '\n' }}{{ JSON.stringify(r.candles) }}</pre>
      </details>
    </div>
    <SettlementDetails :entry="entry" />
  </template>
</template>
