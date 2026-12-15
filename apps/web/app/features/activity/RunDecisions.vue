<script setup lang="ts">
import type { ScanDecision } from '@receipts/contracts/agent-api'
import type { Mode } from '@receipts/contracts/receipts'
import { ratingIdentity } from '../ratings/rating-identity'
import { discoveryLabel, scanLabel } from './scan-copy'

const analystLabels = { fallback: 'Deterministic fallback', claude: 'Claude', codex: 'Codex' } as const

defineProps<{ decisions: ScanDecision[]; mode: Mode }>()
</script>
<template>
  <section aria-labelledby="decision-title">
    <h2 id="decision-title">Candidate decisions</h2>
    <p v-if="!decisions.length">No candidate decisions recorded.</p>
    <ul v-else>
      <li v-for="(decision, index) in decisions" :key="index">
        <div class="result">
          <h3>{{ ratingIdentity(decision.mint, mode).name }}</h3>
          <span class="outcome">{{ scanLabel(decision.outcome) }}</span>
        </div>
        <RouterLink
          v-if="decision.receipt"
          class="receipt"
          :to="{ name: 'rating', params: { id: decision.receipt } }"
        >
          Open receipt <i class="pi pi-arrow-right" aria-hidden="true" />
        </RouterLink>
        <div class="context">
          <p v-if="decision.reason">{{ scanLabel(decision.reason) }}</p>
          <p>Source · {{ discoveryLabel(decision.source) }}</p>
          <p v-if="decision.analystMode">
            Analyst ·
            {{ analystLabels[decision.analystMode] }}
          </p>
          <p v-if="decision.fallbackReason">{{ scanLabel(decision.fallbackReason) }}</p>
          <details>
            <summary>Candidate identifiers</summary>
            <dl>
              <dt>Token mint</dt>
              <dd>{{ decision.mint }}</dd>
              <dt>Pool address</dt>
              <dd>{{ decision.pool }}</dd>
              <template v-if="decision.rating"
                ><dt>Rating ID</dt>
                <dd>{{ decision.rating }}</dd></template
              >
              <template v-if="decision.receipt"
                ><dt>Receipt ID</dt>
                <dd>{{ decision.receipt }}</dd></template
              >
            </dl>
          </details>
        </div>
      </li>
    </ul>
  </section>
</template>
<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.4rem 1rem;
  border-top: 1px solid var(--brand-border);
  padding: 1rem 0;
}
li:last-child {
  padding-bottom: 0;
}
.result {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}
h3 {
  margin: 0;
  font-size: 1.35rem;
}
.outcome {
  border: 1px solid var(--brand-border);
  border-radius: 2rem;
  padding: 0.1rem 0.65rem;
  font-weight: 650;
  text-transform: capitalize;
}
.receipt {
  align-self: start;
  border-radius: 2rem;
  padding: 0.5rem 0.95rem;
  background: var(--brand-ink);
  color: white;
  text-decoration: none;
  font-weight: 650;
}
.receipt i {
  margin-left: 0.4rem;
  font-size: 0.85em;
}
.context {
  grid-column: 1/-1;
}
p {
  margin: 0.1rem 0;
  color: var(--brand-muted);
}
details {
  margin-top: 0.65rem;
}
summary {
  width: fit-content;
  color: var(--brand-accent);
  cursor: pointer;
  font-weight: 650;
}
dl {
  margin: 0.5rem 0 0;
}
dt {
  color: var(--brand-muted);
  font-size: 0.85rem;
}
dd {
  font-family: monospace;
  margin: 0 0 0.5rem;
}
@media (max-width: 520px) {
  li {
    grid-template-columns: 1fr;
  }
  .receipt {
    justify-self: start;
    grid-row: 3;
    margin-top: 0.35rem;
  }
}
</style>
