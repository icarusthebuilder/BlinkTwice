<script setup lang="ts">
import Button from 'primevue/button'
import { percent } from '../../theme/format'
import ModeIndicator from '../../components/ModeIndicator.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import DataState from '../../components/DataState.vue'
import { useRatingsFeed } from './useRatingsFeed'
import { commitmentLabel } from './rating-format'
const { result, error, connection, retry } = useRatingsFeed()
</script>
<template>
  <h1>Token risk ratings</h1>
  <ModeIndicator v-if="result" :mode="result.mode" />
  <p class="intro">
    Inspect a forecast, trace its evidence, and see how it scored against CoinGecko’s GT Score.
  </p>
  <p><RouterLink to="/track-record">Compare all committed ratings</RouterLink></p>
  <p role="status">
    Feed · {{ connection }}
    <Button
      v-if="!error && (connection === 'Disconnected' || connection === 'Reconnecting')"
      label="Retry"
      size="small"
      text
      @click="retry"
    />
  </p>
  <DataState v-if="error" kind="error" :message="error" retry @retry="retry" />
  <DataState v-if="!result && !error" kind="loading" message="Loading ratings…" />
  <DataState
    v-else-if="result && !result.items.length"
    kind="empty"
    message="No v2 ratings have been issued yet."
  />
  <section v-else-if="result" class="ledger-panel rating-feed" aria-label="Latest v2 ratings">
    <article v-for="row in result.items" :key="row.id" class="rating-row">
      <div>
        <small
          >{{
            row.status === 'open' ? 'Active' : row.status[0].toUpperCase() + row.status.slice(1)
          }}
          rating</small
        >
        <RouterLink class="token-link" :to="{ name: 'rating', params: { id: row.id } }">
          {{ row.mint.length > 16 ? row.mint.slice(0, 7) + '…' + row.mint.slice(-6) : row.mint }}
        </RouterLink>
        <details>
          <summary>Full mint address</summary>
          <code>{{ row.mint }}</code>
        </details>
      </div>
      <div><small>24h risk grade</small><RiskGrade :grade="row.grade" /></div>
      <div><small>6h collapse</small>{{ percent(row.p6h) }}</div>
      <div><small>24h collapse</small>{{ percent(row.p24h) }}</div>
      <div>
        <small>Commitment</small>
        <a
          v-if="
            result.mode === 'live' &&
            row.signature &&
            (row.status === 'open' || row.status === 'settled')
          "
          :href="'https://explorer.solana.com/tx/' + encodeURIComponent(row.signature)"
          >View mainnet commitment</a
        >
        <template v-else>{{ commitmentLabel(row.status, result.mode) }}</template>
      </div>
      <ul v-if="row.reasons.length" class="rating-reasons" aria-label="Forecast reasons">
        <li v-for="(claim, index) in row.reasons.slice(0, 3)" :key="index">
          <RouterLink
            :to="{ name: 'rating', params: { id: row.id }, query: { citation: index + 1 } }"
          >
            {{ claim.field }} = {{ claim.value }} {{ claim.unit }}
          </RouterLink>
        </li>
      </ul>
    </article>
  </section>
</template>
