<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import DashboardTopbar from './DashboardTopbar.vue'
import DataState from '../components/DataState.vue'
import { useLedgerFeed } from '../features/ledger/useLedgerFeed'
const route = useRoute()
const usesFeed = computed(() => route.name === 'ledger' || route.name === 'scorecard')
const { feed, error, refresh } = useLedgerFeed(usesFeed)
</script>
<template>
  <div
    class="layout-wrapper"
    :class="{
      'ratings-home': [
        'ratings',
        'rating',
        'track-record',
        'reviews',
        'review',
        'market',
        'activity',
        'scan-run',
        'ledger',
        'receipt',
        'scorecard',
        'missing',
      ].includes(String(route.name)),
    }"
  >
    <DashboardTopbar />
    <div class="layout-main-container">
      <main class="layout-main">
        <DataState v-if="error && usesFeed" kind="error" :message="error" retry @retry="refresh" />
        <slot v-if="!usesFeed || feed" :feed="usesFeed ? feed : undefined" />
        <DataState v-else-if="!error" kind="loading" message="Loading receipts…" />
      </main>
      <footer>
        Data provided by
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">CoinGecko</a>
        · On-chain data provided by
        <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">GeckoTerminal</a>
      </footer>
    </div>
  </div>
</template>
