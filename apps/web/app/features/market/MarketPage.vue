<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import '../../theme/ratings-home.css'
import { readMarketPools } from '../../api/market'
import DataState from '../../components/DataState.vue'
import TokenAvatar from '../../components/TokenAvatar.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import { date } from '../../theme/format'
import { useRatingRequest } from '../ratings/useRatingRequest'

const { result, error, refresh } = useRatingRequest(
  readMarketPools,
  'Live pools unavailable. Try again to fetch pools from CoinGecko.',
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
  <header class="market-intro">
    <h1>Live Solana pools</h1>
    <p>
      Solana pools discovered by CoinGecko, created in the past 24 hours. Highest liquidity first.
    </p>
  </header>
  <section class="market-board" :class="{ 'panel-reveal': result }" aria-label="Pool discovery">
    <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
    <DataState v-else-if="!result" kind="loading" message="Fetching pools from CoinGecko…" />
    <template v-else>
      <div class="board-heading">
        <h2>{{ result.pools.length }} {{ result.pools.length === 1 ? 'pool' : 'pools' }}</h2>
        <span>Updated {{ date(result.fetchedAt) }} · Refreshes every 10 minutes</span>
      </div>
      <p v-if="result.unavailableFeeds.length" class="partial" role="status">
        {{ result.unavailableFeeds.length }} discovery
        {{ result.unavailableFeeds.length === 1 ? 'feed' : 'feeds' }} unavailable. Showing available
        pools.
      </p>
      <DataState
        v-if="!result.pools.length"
        kind="empty"
        message="No qualifying pools in the available feeds."
      />
      <table v-else aria-label="Pools ranked by liquidity">
        <thead>
          <tr>
            <th scope="col">Pool</th>
            <th scope="col" aria-sort="descending">Liquidity (USD) ↓</th>
            <th scope="col">
              24-hour risk forecast
              <small>{{
                result.ratingsMode === 'demo' ? 'Simulated ratings' : 'Live ratings'
              }}</small>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="pool in result.pools" :key="pool.pool">
            <td>
              <div class="identity">
                <TokenAvatar :initials="(pool.name || pool.pool).slice(0, 2).toUpperCase()" />
                <div>
                  <a
                    class="pool-link"
                    :href="'https://www.geckoterminal.com/solana/pools/' + pool.pool"
                    >{{ pool.name || pool.pool }}
                    <i class="pi pi-arrow-up-right" aria-hidden="true"
                  /></a>
                  <small v-if="pool.name">{{
                    pool.pool.length > 15
                      ? pool.pool.slice(0, 6) + '…' + pool.pool.slice(-6)
                      : pool.pool
                  }}</small>
                </div>
              </div>
            </td>
            <td class="liquidity">{{ usd.format(pool.liquidity) }}</td>
            <td>
              <div class="forecast">
                <template v-if="pool.rating">
                  <span class="grade"
                    ><RiskGrade :grade="pool.rating.grade" />
                    {{ pool.rating.status === 'open' ? 'Active' : 'Settled' }}</span
                  >
                  <RouterLink
                    class="receipt"
                    :to="{ name: 'rating', params: { id: pool.rating.id } }"
                    >View receipt <span aria-hidden="true">→</span></RouterLink
                  >
                </template>
                <span v-else>No committed rating</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>
<style scoped>
.market-intro {
  padding: clamp(1.4rem, 3vw, 2.5rem);
  background: var(--brand-mint);
  border-radius: var(--brand-cover-radius);
}
.market-intro p {
  margin: 0;
}
.market-board {
  margin-top: var(--brand-gap);
  padding: clamp(1rem, 2.3vw, 2rem);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
}
.board-heading,
.identity,
.forecast,
.grade {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.board-heading,
.forecast {
  justify-content: space-between;
  flex-wrap: wrap;
}
.board-heading {
  margin-bottom: 1.1rem;
}
.board-heading h2 {
  margin: 0;
  font-size: 1.65rem;
  letter-spacing: -0.04em;
}
.board-heading span,
.forecast,
th,
small {
  color: var(--brand-muted);
  font-size: 0.88rem;
}
.partial {
  background: #fff3c4;
  padding: 0.65rem 1rem;
  border-radius: 0.6rem;
}
table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
th,
td {
  text-align: left;
  padding: 0.8rem 0.6rem;
  border-top: 1px solid var(--brand-border);
  overflow-wrap: anywhere;
}
th {
  background: var(--brand-canvas);
}
th:first-child {
  width: 41%;
}
th:nth-child(2),
.liquidity {
  width: 23%;
  text-align: right;
}
th:last-child,
td:last-child {
  padding-left: clamp(1rem, 3vw, 3rem);
}
th small {
  display: inline-block;
  font-weight: 400;
  margin: 0 0 0 0.35rem;
}
.identity .token-avatar {
  width: 2.45rem;
  height: 2.45rem;
}
.pool-link {
  color: var(--brand-ink);
  font-weight: 700;
  text-decoration: none;
}
.pool-link:hover,
.receipt:hover {
  text-decoration: underline;
}
.pool-link i {
  font-size: 0.7rem;
  color: var(--brand-accent);
}
.liquidity {
  font-weight: 650;
}
.receipt {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2rem;
  font-weight: 700;
  color: var(--brand-accent);
}
@media (max-width: 600px) {
  table,
  tbody {
    display: block;
  }
  thead tr,
  tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(6.6rem, 38%);
  }
  thead {
    display: block;
  }
  th,
  td {
    border: 0;
    padding: 0.45rem 0;
  }
  th:first-child,
  th:nth-child(2),
  .liquidity {
    width: auto;
  }
  th {
    background: transparent;
  }
  th:last-child {
    grid-column: 1 / -1;
    padding: 0.25rem 0 0.65rem;
  }
  tbody tr {
    padding: 0.65rem 0;
    border-top: 1px solid var(--brand-border);
    align-items: center;
  }
  td:last-child {
    grid-column: 1 / -1;
    padding: 0.15rem 0 0 3.1rem;
  }
}
</style>
