<script setup lang="ts">
import { computed } from 'vue'
import Button from 'primevue/button'
import TokenAvatar from '../../components/TokenAvatar.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import type { RatingDetail } from '../../api/ratings'
import { percent } from '../../theme/format'
import { ratingIdentity } from './rating-identity'
import RatingShare from './RatingShare.vue'
const props = defineProps<{ detail: RatingDetail }>()
defineEmits<{ inspect: [] }>()
const asset = computed(() =>
  ratingIdentity(props.detail.receipt.mint, props.detail.mode, props.detail.token),
)
const statusLabels = {
  open: 'Active rating',
  settled: 'Settled rating',
  pending: 'Pending rating',
  rejected: 'Rejected rating',
}
</script>
<template>
  <header class="forecast">
    <div class="identity">
      <div class="asset-meta">
        <TokenAvatar :image-url="asset.imageUrl" :initials="asset.initials" /><span>{{
          statusLabels[detail.status]
        }}</span>
      </div>
      <h1>{{ asset.name }}</h1>
      <span v-if="asset.symbol" class="symbol">{{ asset.symbol }}</span>
      <ModeIndicator :mode="detail.mode" />
    </div>
    <div class="probabilities">
      <h2>Collapse forecast</h2>
      <p>
        A collapse is recorded when a five-minute price low or a scheduled liquidity measurement
        reaches 20% or less of its starting value.
      </p>
      <div class="grade">
        <span>24-hour risk grade</span><RiskGrade :grade="detail.analyst.rating.grade" />
      </div>
      <dl class="horizons">
        <div
          v-for="(probability, index) in [detail.analyst.rating.p6h, detail.analyst.rating.p24h]"
          :key="index"
        >
          <dt>Within {{ index === 0 ? 6 : 24 }} hours</dt>
          <dd>{{ percent(probability) }}</dd>
          <meter min="0" max="1" :value="probability" aria-hidden="true" />
        </div>
      </dl>
      <div class="actions">
        <Button label="Inspect evidence" icon="pi pi-arrow-down" @click="$emit('inspect')" />
        <RatingShare
          v-if="detail.status === 'open' || detail.status === 'settled'"
          :detail="detail"
        />
      </div>
    </div>
  </header>
</template>
<style scoped>
.forecast {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
  gap: var(--brand-gap);
}
.identity,
.probabilities {
  border-radius: var(--brand-cover-radius);
  padding: clamp(1.4rem, 3vw, 3rem);
}
.identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  background: radial-gradient(ellipse at 10% 12%, #ffbd93, transparent 68%), #f8e1d7;
}
.asset-meta,
.grade,
.actions {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  flex-wrap: wrap;
}
.asset-meta,
.symbol {
  font-weight: 650;
}
.identity h1 {
  font-size: clamp(2.8rem, 5.5vw, 5rem);
  line-height: 0.98;
  margin: 1.5rem 0 0.35rem;
}
.identity .mode {
  margin: auto 0 0;
  padding-top: 1.25rem;
  color: var(--brand-ink);
}
.probabilities {
  background: var(--brand-surface);
  border: 1px solid var(--brand-border);
}
.grade {
  margin-top: 0.6rem;
  color: var(--brand-muted);
}
.horizons {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.2rem;
  margin: 1.4rem 0;
}
.horizons dt {
  color: var(--brand-muted);
}
.horizons dd {
  font-size: clamp(2rem, 4vw, 3.8rem);
  line-height: 1.15;
  letter-spacing: -0.05em;
}
meter {
  display: block;
  appearance: none;
  width: 100%;
  height: 0.4rem;
  border: 0;
  background: var(--brand-canvas);
  border-radius: 1rem;
  margin-top: 0.45rem;
}
meter::-webkit-meter-bar {
  border: 0;
  background: var(--brand-canvas);
}
meter::-webkit-meter-optimum-value {
  background: var(--brand-accent);
}
meter::-moz-meter-bar {
  background: var(--brand-accent);
}
.actions :deep(.p-button) {
  border-radius: 2rem;
}
.actions :deep(.p-button:first-child) {
  color: white;
  background: var(--brand-ink);
  border-color: var(--brand-ink);
}
.actions :deep(.p-button:nth-child(2)) {
  color: var(--brand-ink);
  background: transparent;
  border-color: var(--brand-border);
}
@media (max-width: 700px) {
  .forecast {
    grid-template-columns: 1fr;
  }
  .identity h1 {
    margin-top: 1rem;
  }
}
</style>
