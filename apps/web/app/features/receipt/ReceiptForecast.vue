<script setup lang="ts">
import type { Entry } from '@receipts/contracts/receipts'
import ModeIndicator from '../../components/ModeIndicator.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import { percent, date } from '../../theme/format'
defineProps<{ entry: Entry }>()
</script>
<template>
  <header class="receipt-forecast">
    <div class="receipt-identity">
      <strong><i class="pi pi-file" aria-hidden="true" /> Forecast receipt</strong>
      <h1>{{ entry.receipt.name }}</h1>
      <ModeIndicator :mode="entry.receipt.mode" />
      <p>Issued {{ date(entry.receipt.issued) }} · Method {{ entry.receipt.rules.version }}</p>
      <small v-if="entry.start === null">Pending commitment</small>
      <small v-else-if="entry.start !== entry.receipt.issued"
        >Committed {{ date(entry.start) }}</small
      >
    </div>
    <section class="receipt-panel estimates" aria-labelledby="estimate-heading">
      <h2 id="estimate-heading">Collapse risk at issuance</h2>
      <p class="grade">Forecast grade <RiskGrade :grade="entry.receipt.grade" /></p>
      <dl>
        <div v-for="hours in [6, 24] as const" :key="hours">
          <dt>{{ hours }}h provisional estimate</dt>
          <dd>{{ percent(entry.receipt.estimates[hours]) }}</dd>
          <meter min="0" max="1" :value="entry.receipt.estimates[hours]" aria-hidden="true" />
        </div>
      </dl>
    </section>
  </header>
</template>
<style scoped>
.receipt-forecast {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--brand-gap);
}
.receipt-identity {
  min-width: 0;
  border-radius: var(--brand-cover-radius);
  padding: clamp(1.25rem, 3vw, 2.75rem);
  background: radial-gradient(ellipse at top left, #ffbd93, transparent 70%), #f8e1d7;
}
.receipt-identity strong,
.grade {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.receipt-identity i {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: var(--brand-ink);
  color: white;
}
h1 {
  margin: 1.25rem 0 0.7rem;
  line-height: 0.98;
}
.receipt-identity .mode {
  color: var(--brand-ink);
}
.receipt-identity p {
  margin: 0.5rem 0 0;
}
.estimates dl {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 1.3rem 0 0;
}
.estimates dt,
.grade {
  color: var(--brand-muted);
}
.estimates dd {
  font-size: clamp(2.3rem, 4.5vw, 4.4rem);
  letter-spacing: -0.06em;
  line-height: 1.15;
}
meter {
  width: 100%;
  height: 0.55rem;
  display: block;
  margin-top: 0.7rem;
  appearance: none;
  background: var(--brand-canvas);
  border: 0;
  border-radius: 1rem;
}
meter::-webkit-meter-bar {
  background: var(--brand-canvas);
  border: 0;
}
meter::-webkit-meter-optimum-value {
  background: var(--brand-accent);
}
meter::-moz-meter-bar {
  background: var(--brand-accent);
}
@media (max-width: 700px) {
  .receipt-forecast {
    grid-template-columns: 1fr;
  }
}
</style>
