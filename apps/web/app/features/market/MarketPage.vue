<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { readMarketPools } from '../../api/market'
import DataState from '../../components/DataState.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import { date } from '../../theme/format'
import { useRatingRequest } from '../ratings/useRatingRequest'

const { result, error, refresh } = useRatingRequest(
  readMarketPools,
  'Live pools unavailable. Check the server CoinGecko key or retry shortly.',
)
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  void refresh()
  timer = setInterval(() => void refresh(), 600_000)
})
onUnmounted(() => clearInterval(timer))
</script>
<template>
  <h1>Live Solana pools</h1>
  <p class="intro">
    CoinGecko pools created in the past 24 hours, ranked by liquidity. Open a receipt to inspect the
    forecast and its evidence.
  </p>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!result" kind="loading" message="Fetching pools from CoinGecko…" />
  <section v-else class="sheet">
    <p>Fetched {{ date(result.fetchedAt) }} · Refreshes every 10 minutes</p>
    <p v-if="result.unavailableFeeds.length" role="status">
      {{ result.unavailableFeeds.length }} discovery feed(s) unavailable. Showing available pools.
    </p>
    <DataState
      v-if="!result.pools.length"
      kind="empty"
      message="No qualifying pools in the available feeds."
    />
    <table v-else>
      <thead>
        <tr>
          <th scope="col">Pool</th>
          <th scope="col">Liquidity (USD)</th>
          <th scope="col">
            BlinkTwice rating
            <small>{{
              result.ratingsMode === 'demo' ? 'Simulated ratings' : 'Live ratings'
            }}</small>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="pool in result.pools" :key="pool.pool">
          <td>
            <a :href="'https://www.geckoterminal.com/solana/pools/' + pool.pool">{{
              pool.name || pool.pool
            }}</a>
          </td>
          <td>{{ usd.format(pool.liquidity) }}</td>
          <td>
            <template v-if="pool.rating">
              <div class="forecast-grade">24h <RiskGrade :grade="pool.rating.grade" /></div>
              <small>{{ pool.rating.status === 'open' ? 'Active' : 'Settled' }}</small>
              <RouterLink :to="{ name: 'rating', params: { id: pool.rating.id } }">
                View receipt
              </RouterLink>
            </template>
            <span v-else>No committed rating</span>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
<style scoped>
table {
  width: 100%;
  border-collapse: collapse;
}
td,
th {
  text-align: left;
  padding: 0.55rem 0.25rem;
  overflow-wrap: anywhere;
}
td:nth-child(2),
th:nth-child(2) {
  text-align: right;
}
td:last-child,
th:last-child {
  padding-left: 0.8rem;
}
small {
  display: block;
  font-weight: normal;
}
.forecast-grade {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
}
</style>
