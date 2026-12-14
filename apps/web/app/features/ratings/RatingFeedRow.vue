<script setup lang="ts">
import type { RatingSummary } from '../../api/ratings'
import type { Mode } from '@receipts/contracts/receipts'
import RiskGrade from '../../components/RiskGrade.vue'
import { percent } from '../../theme/format'
import { commitmentLabel } from './rating-format'
import { computed } from 'vue'
import TokenAvatar from '../../components/TokenAvatar.vue'
import { evidenceCopy } from './evidence-copy'
const props = defineProps<{ rating: RatingSummary; mode: Mode }>()
const demoTokens: Record<string, NonNullable<RatingSummary['token']>> = {
  ['1'.repeat(32)]: { name: 'Solstice', symbol: 'SOLS', imageUrl: '/brand/demo-solstice.svg' },
  ['3'.repeat(32)]: { name: 'Tidal', symbol: 'TIDE', imageUrl: '/brand/demo-tidal.svg' },
}
const token = computed(
  () => props.rating.token ?? (props.mode === 'demo' ? demoTokens[props.rating.mint] : undefined),
)
const shortMint = computed(() =>
  props.rating.mint.length > 16
    ? props.rating.mint.slice(0, 7) + '…' + props.rating.mint.slice(-6)
    : props.rating.mint,
)
</script>

<template>
  <article class="rating-row">
    <header class="token-heading">
      <TokenAvatar
        :image-url="token?.imageUrl"
        :initials="(token?.symbol || token?.name || rating.mint).slice(0, 2).toUpperCase()"
      />
      <div>
        <small
          >{{
            rating.status === 'open'
              ? 'Active'
              : rating.status[0].toUpperCase() + rating.status.slice(1)
          }}
          rating</small
        >
        <RouterLink class="token-link" :to="{ name: 'rating', params: { id: rating.id } }">{{
          token?.name || token?.symbol || shortMint
        }}</RouterLink>
        <span v-if="token?.symbol && token.name" class="token-symbol">{{ token.symbol }}</span>
        <details>
          <summary>Token address</summary>
          <code>{{ rating.mint }}</code>
        </details>
      </div>
    </header>
    <div><small>24-hour risk grade</small><RiskGrade :grade="rating.grade" /></div>
    <div class="collapse-risk">
      <small>Collapse risk</small
      ><span
        >Within 6 hours <b>{{ percent(rating.p6h) }}</b></span
      ><span
        >Within 24 hours <b>{{ percent(rating.p24h) }}</b></span
      >
    </div>
    <div>
      <small>Commitment</small>
      <a
        v-if="
          mode === 'live' &&
          rating.signature &&
          (rating.status === 'open' || rating.status === 'settled')
        "
        :href="'https://explorer.solana.com/tx/' + encodeURIComponent(rating.signature)"
        >View mainnet commitment</a
      >
      <template v-else>{{ commitmentLabel(rating.status, mode) }}</template>
    </div>
    <section v-if="rating.reasons.length" class="rating-signals">
      <h3>What informed this rating</h3>
      <ul class="rating-reasons" aria-label="Forecast reasons">
        <li v-for="(claim, index) in rating.reasons.slice(0, 3)" :key="index">
          <RouterLink
            :to="{ name: 'rating', params: { id: rating.id }, query: { citation: index + 1 } }"
          >
            {{ evidenceCopy(claim) }}
          </RouterLink>
        </li>
      </ul>
    </section>
  </article>
</template>

<style scoped>
.rating-row {
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 0.7fr) minmax(0, 1.2fr) minmax(0, 1fr);
}
.token-heading {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
}
.token-symbol {
  margin-inline-start: 0.5rem;
  color: var(--muted);
  font-size: 0.85rem;
}
.collapse-risk span {
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
  max-width: 15rem;
}
.rating-signals {
  grid-column: 1/-1;
}
.rating-signals h3 {
  font-size: 0.94rem;
  margin: 0.3rem 0 0.55rem;
  font-weight: 650;
  letter-spacing: normal;
}
@media (max-width: 980px) {
  .rating-row {
    grid-template-columns: 1fr 1.45fr;
  }
  .token-heading,
  .rating-row > div:nth-of-type(3) {
    grid-column: 1/-1;
  }
}
</style>
