<script setup lang="ts">
import type { Mode } from '@receipts/contracts/receipts'
defineProps<{ mode: Mode }>()
</script>
<template>
  <span class="mode"
    ><i class="pi pi-circle-fill" aria-hidden="true" />
    {{
      mode === 'demo'
        ? 'Synthetic replay · simulated transactions'
        : 'Live forecasts · Solana mainnet'
    }}</span
  >
</template>
