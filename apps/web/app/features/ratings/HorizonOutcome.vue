<script setup lang="ts">
import { computed } from 'vue'
import type { RatingDetail } from '../../api/ratings'
import { date, percent } from '../../theme/format'
import { usdc } from './rating-format'

const props = defineProps<{ detail: RatingDetail; horizon: RatingDetail['horizons'][number] }>()
const settlement = computed(() => props.horizon.settlement)
const breach = computed(() => settlement.value?.result.breach)
const entitlement = computed(() => settlement.value?.score.entitlement)
const payments = computed(() =>
  props.detail.payments.filter((p) => p.horizon === props.horizon.horizon),
)
const confirmed = computed(() => payments.value.filter((p) => p.signature))
const outcome = computed(
  () =>
    settlement.value?.result.outcome ??
    (props.detail.status === 'rejected' ? 'rejected' : 'pending'),
)
const titles = {
  collapse: 'Collapse detected',
  survived: 'No collapse detected',
  unresolved: 'Insufficient data',
  rejected: 'Rating rejected',
  pending: 'Awaiting result',
}
const testAmount = (micros: number): string => usdc(micros).replace('devnet', 'test')
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
})
const fullyPaid = computed(
  () =>
    !!settlement.value?.claimantCount && confirmed.value.length === settlement.value.claimantCount,
)
const paymentTitle = computed(() => {
  if (fullyPaid.value)
    return props.detail.mode === 'demo' ? 'Simulated payout' : 'Devnet payout confirmed'
  return payments.value.length ? 'Payout pending' : 'Allocated'
})
const amount = computed(() =>
  fullyPaid.value
    ? confirmed.value.reduce((sum, p) => sum + p.amountMicros, 0)
    : (entitlement.value?.poolMicros ?? 0),
)
</script>
<template>
  <article :data-horizon="horizon.horizon" tabindex="-1" class="outcome-card">
    <span class="period">{{ horizon.horizon }}-hour forecast</span>
    <h3>{{ titles[outcome] }}</h3>
    <p v-if="breach">
      {{ breach.source === 'candleLow' ? 'The token price' : 'Pool liquidity' }}
      {{
        breach.observedUsd === Number(breach.thresholdUsd) ? 'reached the threshold of' : 'fell to'
      }}
      {{ dollars.format(breach.observedUsd)
      }}<template v-if="breach.observedUsd !== Number(breach.thresholdUsd)"
        >, below the {{ dollars.format(Number(breach.thresholdUsd)) }} threshold</template
      >.
    </p>
    <p v-else-if="outcome === 'unresolved'">
      Coverage incomplete. Missing observations keep scoring and payout open.
    </p>
    <p v-else-if="outcome === 'survived'">
      Price and liquidity stayed above their thresholds throughout the window.
    </p>
    <p v-else-if="outcome === 'rejected'">This rating was rejected before settlement.</p>
    <p v-else-if="detail.start">Window ends {{ date(detail.start + horizon.horizon * 3600) }}.</p>
    <p v-else>The forecast window starts once the rating is confirmed.</p>

    <div v-if="settlement && entitlement?.status === 'allocated'" class="payout">
      <span class="period">{{ paymentTitle }}</span>
      <strong>{{ testAmount(amount) }}</strong>
      <small
        >{{ fullyPaid ? 'To' : 'For' }} {{ settlement.claimantCount }}
        {{ settlement.claimantCount === 1 ? 'recipient' : 'recipients' }}</small
      >
    </div>
    <p v-else-if="entitlement?.status === 'agentCredit'" class="payout">
      No payout due. BlinkTwice matched or beat the GeckoTerminal benchmark.
    </p>
    <p v-else-if="entitlement?.status === 'unclaimed'" class="payout">
      No payout due. The benchmark won, but no wallets claimed this rating.
    </p>

    <details v-if="settlement">
      <summary>Score and payment details</summary>
      <dl>
        <template v-if="detail.start"
          ><dt>Window end</dt>
          <dd>{{ date(detail.start + horizon.horizon * 3600) }}</dd></template
        >
        <template v-if="breach"
          ><dt>Threshold reached</dt>
          <dd>{{ date(breach.timestamp) }}</dd></template
        >
        <template v-if="outcome === 'unresolved'"
          ><dt>Missing candles</dt>
          <dd>{{ settlement.result.missingCandleOpenings.length }}</dd>
          <dt>Missing reserve samples</dt>
          <dd>{{ settlement.result.missingReserveSlots.length }}</dd></template
        >
      </dl>
      <template v-if="outcome !== 'unresolved'">
        <p>Lower Brier scores mean a more accurate forecast.</p>
        <dl>
          <dt>BlinkTwice score</dt>
          <dd>{{ settlement.score.agentBrier }}</dd>
          <dt>GeckoTerminal benchmark</dt>
          <dd>{{ settlement.score.benchmarkBrier }}</dd>
          <dt>Benchmark collapse estimate</dt>
          <dd>{{ percent(settlement.score.benchmarkProbability) }}</dd>
          <dt>Stake</dt>
          <dd>{{ testAmount(detail.receipt.stakeMicrosPerHorizon) }}</dd>
          <dt>Allocated pool</dt>
          <dd>{{ testAmount(settlement.score.entitlement.poolMicros) }}</dd>
        </dl>
        <div v-for="payment in payments" :key="payment.wallet" class="transfer">
          <strong>{{ testAmount(payment.amountMicros) }}</strong>
          <small
            >{{ detail.mode === 'demo' ? 'Simulated' : 'Devnet' }} transfer &middot;
            {{ payment.signature ? 'confirmed' : (payment.reason ?? 'pending') }}</small
          >
          <small>Recipient wallet</small><code>{{ payment.wallet }}</code>
          <a
            v-if="detail.mode === 'live' && payment.signature"
            :href="
              'https://explorer.solana.com/tx/' +
              encodeURIComponent(payment.signature) +
              '?cluster=devnet'
            "
            >View devnet transfer</a
          >
        </div>
      </template>
    </details>
  </article>
</template>
<style scoped>
.outcome-card {
  min-width: 0;
  padding: clamp(1rem, 2.5vw, 2rem);
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  background: var(--brand-canvas);
  overflow-wrap: anywhere;
}
.period,
small,
dt {
  color: var(--brand-muted);
  font-size: 0.875rem;
}
h3 {
  margin: 0.4rem 0;
  font-size: clamp(1.35rem, 2.2vw, 1.8rem);
  line-height: 1.15;
}
p {
  margin: 0.65rem 0 0;
}
.payout,
details,
.transfer {
  margin-top: 1rem;
  border-top: 1px solid var(--brand-border);
  padding-top: 1rem;
}
.payout strong,
small,
code {
  display: block;
}
.payout strong {
  margin: 0.25rem 0;
  font-size: 1.2rem;
}
summary {
  font-weight: 650;
  color: var(--brand-accent);
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.45rem;
}
dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
code {
  user-select: all;
}
</style>
