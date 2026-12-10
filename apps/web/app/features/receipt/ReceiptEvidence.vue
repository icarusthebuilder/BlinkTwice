<script setup lang="ts">
import { computed } from 'vue'
import type { Entry, Fact } from '@receipts/contracts/receipts'
const props = defineProps<{ entry: Entry }>()
const receipt = computed(() => props.entry.receipt)
function savedValue(fact?: Fact): string {
  return fact?.value == null ? 'Unavailable' : [fact.value, fact.unit].join(' ')
}
const observations = computed(() => {
  const { facts, explanation, explanationCitations, forecastTrace } = receipt.value
  if (!explanationCitations)
    return explanation.map((label) => {
      const fact = facts.find((candidate) => candidate.label === label)
      return { label, value: savedValue(fact), inputs: fact ? [fact] : [] }
    })
  return explanationCitations.map((citation) => {
    const factor = forecastTrace?.factors.find((candidate) => candidate.id === citation.factorId)
    return {
      label: citation.factorId.replaceAll('_', ' '),
      value: factor?.value?.toLocaleString('en', { maximumFractionDigits: 6 }) ?? 'Unavailable',
      inputs: citation.inputs.map((input) => {
        const fact = facts.find(
          (candidate) => candidate.source === input.source && candidate.field === input.field,
        )
        return {
          ...input,
          label: fact?.label ?? input.field,
          value: fact?.value ?? null,
          unit: fact?.unit ?? '',
        }
      }),
    }
  })
})
</script>
<template>
  <h2>Evidence at issuance</h2>
  <p>
    Reference close {{ receipt.reference[1] }} USD. A collapse requires two consecutive five-minute
    closes at least 70% below this price.
  </p>
  <h3>Selected forecast observations</h3>
  <details v-for="observation in observations" :key="observation.label">
    <summary>{{ observation.label }} · {{ observation.value }}</summary>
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
