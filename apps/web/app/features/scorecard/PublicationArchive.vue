<script setup lang="ts">
import { computed } from 'vue'
import type { DailyReview } from '@receipts/contracts/scorecard'
import type { LedgerFeed } from '../../api/ledger'

const props = defineProps<{ feed: LedgerFeed }>()
const names = computed(() => new Map(props.feed.entries.map((entry) => [entry.id, entry.name])))
function dailyReview(body: Record<string, unknown>): DailyReview | undefined {
  if (body.formatVersion === 2 && Array.isArray(body.results) && Array.isArray(body.summaries))
    return body as unknown as DailyReview
}
const publications = computed(() =>
  props.feed.publications.map((publication) => ({
    ...publication,
    review: dailyReview(publication.body),
  })),
)
</script>
<template>
  <section class="publication-archive">
    <h2>Methodology archive</h2>
    <p v-if="!publications.length">Awaiting the first publication.</p>
    <details v-for="publication in publications" :key="publication.id">
      <summary>{{ publication.id }}</summary>
      <template v-if="publication.review">
        <h3>Frozen review · {{ publication.review.day }} UTC</h3>
        <p>Horizons due during the preceding UTC day. {{ publication.review.decision }}</p>
        <p v-if="!publication.review.summaries.length">No horizons were due.</p>
        <p v-for="group in publication.review.summaries" :key="group.methodHash + group.horizon">
          Method {{ group.version }} · {{ group.horizon }}h · {{ group.scored }} scored ·
          {{ group.missed }} missed
        </p>
        <ul>
          <li v-for="row in publication.review.results" :key="row.receipt + row.horizon">
            <RouterLink :to="{ name: 'receipt', params: { id: row.receipt } }">{{
              names.get(row.receipt) ?? row.receipt
            }}</RouterLink>
            · {{ row.horizon }}h · {{ row.missed ? 'missed' : row.status }}
          </li>
        </ul>
      </template>
      <p v-else-if="publication.id.startsWith('review/')">
        Archived daily review · {{ publication.body.decision ?? 'See original publication' }}
      </p>
      <a
        v-if="publication.signature"
        :href="'https://explorer.solana.com/tx/' + publication.signature"
        >Mainnet commitment</a
      >
      <details>
        <summary>Original publication</summary>
        <pre>{{ JSON.stringify(publication.body, null, 2) }}</pre>
      </details>
    </details>
  </section>
</template>
<style scoped>
.publication-archive {
  background: var(--brand-surface);
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  padding: clamp(1rem, 2.3vw, 2rem);
  overflow-wrap: anywhere;
}
h2 {
  margin: 0 0 0.5rem;
}
details {
  padding: 0;
}
details:last-child {
  border-bottom: 0;
}
summary {
  padding: 0.85rem 0.2rem;
  font-weight: 650;
}
li {
  padding-block: 0.2rem;
}
</style>
