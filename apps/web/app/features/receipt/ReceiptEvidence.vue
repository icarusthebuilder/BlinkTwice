<script setup lang="ts">
import { computed } from 'vue'
import type { Entry, Fact } from '@receipts/contracts/receipts'
import { receiptObservations } from './receipt-observations'
const props = defineProps<{ entry: Entry }>()
const receipt = computed(() => props.entry.receipt)
function savedValue(fact?: Fact): string {
  return fact?.value == null ? 'Unavailable' : [fact.value, fact.unit].join(' ')
}
const observations = computed(() => receiptObservations(receipt.value))
</script>
<template>
  <h2>Evidence at issuance</h2>
  <p>
    Reference close {{ receipt.reference[1] }} USD. A collapse requires two consecutive five-minute
    closes at least 70% below this price.
  </p>
  <h3>Selected forecast observations</h3>
  <details v-for="observation in observations" :key="observation.key">
    <summary>{{ observation.summary }}</summary>
    <p v-if="observation.factorId">
      Model factor <code>{{ observation.factorId }}</code> · Normalized value
      {{ observation.modelValue ?? 'Unavailable' }}
    </p>
    <ul>
      <li v-for="input in observation.inputs" :key="input.source + input.field">
        {{ input.label }} · {{ savedValue(input) }}<br />
        <code>{{ input.source }}</code> · <code>{{ input.field }}</code>
      </li>
    </ul>
  </details>
  <details>
    <summary>All observed and missing inputs</summary>
    <dl>
      <template v-for="fact in receipt.facts" :key="fact.label"
        ><dt>{{ fact.label }}</dt>
        <dd>{{ savedValue(fact) }}</dd></template
      >
    </dl>
  </details>
  <details>
    <summary>Inspect evidence and source fields</summary>
    <pre>{{ JSON.stringify({ facts: receipt.facts, evidence: receipt.evidence }, null, 2) }}</pre>
  </details>
</template>
