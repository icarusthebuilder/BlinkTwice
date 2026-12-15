<script setup lang="ts">
import type { Resolution } from '@receipts/contracts/receipts'
import { date } from '../../theme/format'
defineProps<{ result: Resolution }>()
</script>
<template>
  <template v-if="result.resolutionTrace">
    <p>
      BlinkTwice called {{ result.resolutionTrace.agentCall }} · GT benchmark called
      {{ result.resolutionTrace.benchmarkCall ?? 'unavailable' }}
    </p>
    <p v-if="result.outcome === 'collapse' && result.resolutionTrace.decisivePair">
      Decisive closes at or below {{ result.resolutionTrace.collapseThreshold }} USD (candle opening
      times):
      <span v-for="opening in result.resolutionTrace.decisivePair" :key="opening">
        {{ date(opening) }} ({{ result.candles.find(([time]) => time === opening)?.[1] }} USD)
      </span>
    </p>
    <p v-if="result.outcome === 'unresolved'">A gap could conceal two consecutive low closes.</p>
    <details v-if="result.resolutionTrace.missingRanges.length">
      <summary>Missing candle intervals</summary>
      <ul>
        <li v-for="[first, last] in result.resolutionTrace.missingRanges" :key="first">
          {{ date(first) }} through {{ date(last) }} (inclusive opening times)
        </li>
      </ul>
    </details>
  </template>
  <p v-else>Legacy outcome. The saved candles are available below.</p>
</template>
