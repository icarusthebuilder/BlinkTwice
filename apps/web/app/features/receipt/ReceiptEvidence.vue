<script setup lang="ts">
import { computed } from 'vue'
import type { Entry, Fact } from '@receipts/contracts/receipts'
import { receiptObservations } from './receipt-observations'
const props = defineProps<{ entry: Entry }>()
const receipt = computed(() => props.entry.receipt)
function savedValue(fact?: Fact): string {
  if (fact?.value == null) return 'Unavailable'
  if (fact.unit === 'flag')
    return fact.value === 1 ? 'Active' : fact.value === 0 ? 'Inactive' : 'Unavailable'
  if (fact.unit === '%') return fact.value + '%'
  return [fact.value, fact.unit].filter(Boolean).join(' ')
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
    <p
      v-if="observation.factorId === 'holder_concentration' && observation.inputs[0]?.value != null"
    >
      The ten largest holders held {{ observation.inputs[0].value }}% of the token supply when this
      forecast was made.
    </p>
    <p
      v-else-if="
        observation.factorId === 'freeze_authority' &&
        (observation.inputs[0]?.value === 0 || observation.inputs[0]?.value === 1)
      "
    >
      Freeze authority was {{ observation.inputs[0].value === 1 ? 'active' : 'inactive' }} when this
      forecast was made.
    </p>
    <details>
      <summary>Technical details</summary>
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
