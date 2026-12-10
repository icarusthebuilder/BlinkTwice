<script setup lang="ts">
import { ref, watchPostEffect } from 'vue'
import { useRoute } from 'vue-router'
import type { RatingDetail } from '../../api/ratings'
import { date, percent } from '../../theme/format'
import { usdc } from './rating-format'
defineProps<{ detail: RatingDetail }>()
const route = useRoute()
const panels = ref<HTMLElement>()
watchPostEffect(() => {
  const horizon = route.query.horizon
  if (horizon === '6' || horizon === '24')
    panels.value?.querySelector<HTMLElement>(`[data-horizon="${horizon}"]`)?.focus()
})
</script>
<template>
  <h2>Outcomes and payouts</h2>
  <p>
    Lower Brier scores win. When GT wins, the score difference sets the fraction of the horizon
    stake shared by claimants.
  </p>
  <div ref="panels" class="grid">
    <article v-for="h in detail.horizons" :key="h.horizon" :data-horizon="h.horizon" tabindex="-1">
      <h3>
        {{ h.horizon }}h ·
        {{
          h.settlement?.result.outcome ?? (detail.status === 'rejected' ? 'rejected' : 'pending')
        }}
      </h3>
      <small v-if="detail.start">Window ends {{ date(detail.start + h.horizon * 3600) }}</small>
      <template v-if="h.settlement">
        <p v-if="h.settlement.result.breach">
          Observed
          {{ h.settlement.result.breach.source === 'candleLow' ? 'candle low' : 'reserve' }} of
          {{ h.settlement.result.breach.observedUsd }} USD at
          {{ date(h.settlement.result.breach.timestamp) }}. Collapse threshold
          {{ h.settlement.result.breach.thresholdUsd }} USD.
        </p>
        <p v-if="h.settlement.result.outcome === 'unresolved'">
          Coverage incomplete. Missing
          {{ h.settlement.result.missingCandleOpenings.length }} candles and
          {{ h.settlement.result.missingReserveSlots.length }} reserve samples. Scoring and payout
          remain open.
        </p>
        <template v-else>
          <dl>
            <dt>Agent Brier</dt>
            <dd>{{ h.settlement.score.agentBrier }}</dd>
            <dt>GT baseline Brier</dt>
            <dd>{{ h.settlement.score.benchmarkBrier }}</dd>
            <dt>GT collapse estimate</dt>
            <dd>{{ percent(h.settlement.score.benchmarkProbability) }}</dd>
          </dl>
          <p v-if="h.settlement.score.entitlement.status === 'agentCredit'">
            The agent matched or beat GT. No payout is due.
          </p>
          <p v-else-if="h.settlement.score.entitlement.status === 'unclaimed'">
            GT won. No wallets claimed this rating.
          </p>
          <p v-else>
            GT won. {{ usdc(h.settlement.score.entitlement.poolMicros) }} allocated across
            {{ h.settlement.claimantCount }} claimant(s) from a
            {{ usdc(detail.receipt.stakeMicrosPerHorizon) }} stake.
          </p>
          <p
            v-for="payment in detail.payments.filter((p) => p.horizon === h.horizon)"
            :key="payment.wallet"
          >
            {{ detail.mode === 'demo' ? 'Simulated payout' : 'Devnet payout' }} ·
            {{ usdc(payment.amountMicros) }} ·
            {{ payment.signature ? 'confirmed' : (payment.reason ?? 'pending') }}
            <br />Recipient <code>{{ payment.wallet }}</code>
            <a
              v-if="detail.mode === 'live' && payment.signature"
              :href="
                'https://explorer.solana.com/tx/' +
                encodeURIComponent(payment.signature) +
                '?cluster=devnet'
              "
            >
              View devnet transfer</a
            >
          </p>
        </template>
      </template>
    </article>
  </div>
</template>
