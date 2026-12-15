<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import RiskGrade from '../../components/RiskGrade.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import DataState from '../../components/DataState.vue'
import type { LedgerFeed } from '../../api/ledger'
import { percent, date } from '../../theme/format'
import '../../theme/ratings-home.css'
const props = defineProps<{ feed: LedgerFeed }>()
const router = useRouter()
const route = useRoute()
const search = computed({
  get: () => (typeof route.query.q === 'string' ? route.query.q : ''),
  set: (value: string) => {
    void router.replace({ name: 'ledger', query: { ...route.query, q: value || undefined } })
  },
})
const entries = computed(() =>
  props.feed.entries.filter((entry) =>
    (entry.name + ' ' + entry.mint).toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
)
</script>
<template>
  <div class="forecast-ledger">
    <header class="ledger-heading">
      <div>
        <h1>Forecast ledger</h1>
        <ModeIndicator :mode="feed.mode" />
      </div>
      <p>Estimated collapse risk at the time each forecast was issued.</p>
    </header>
    <section class="receipt-list" aria-label="Forecast receipts">
      <div class="lookup">
        <IconField>
          <InputIcon class="pi pi-search" />
          <InputText
            v-model="search"
            type="search"
            aria-label="Find a token or mint"
            placeholder="Find a token or mint"
          />
        </IconField>
        <span role="status"
          >{{ entries.length }} {{ entries.length === 1 ? 'receipt' : 'receipts' }}</span
        >
      </div>
      <ul v-if="entries.length">
        <li v-for="entry in entries" :key="entry.id" class="receipt-row">
          <div class="identity">
            <RouterLink :to="{ name: 'receipt', params: { id: entry.id } }">
              {{ entry.name }} <i class="pi pi-arrow-up-right" aria-hidden="true" />
            </RouterLink>
            <small
              >Mint <code>{{ entry.mint }}</code></small
            >
            <small :title="entry.id"
              >Receipt <code>{{ entry.id.slice(0, 12) }}</code></small
            >
          </div>
          <dl class="forecast-values">
            <div>
              <dt>Grade</dt>
              <dd><RiskGrade :grade="entry.grade" /></dd>
            </div>
            <div v-for="horizon in [6, 24] as const" :key="horizon">
              <dt>{{ horizon }}h risk</dt>
              <dd>{{ percent(entry.estimates[horizon]) }}</dd>
            </div>
            <div class="issue-time">
              <dt>Issued</dt>
              <dd>
                <time :datetime="new Date(entry.start * 1000).toISOString()">{{
                  date(entry.start)
                }}</time>
              </dd>
            </div>
          </dl>
        </li>
      </ul>
      <DataState
        v-else
        kind="empty"
        :message="
          feed.entries.length
            ? 'No matching receipts.'
            : 'Waiting for the first confirmed forecast.'
        "
      />
    </section>
    <details class="skipped">
      <summary>Skipped candidates ({{ feed.skips.length }})</summary>
      <ul v-if="feed.skips.length">
        <li v-for="skip in feed.skips" :key="skip.mint + '-' + skip.at">
          <strong>{{ skip.reason }}</strong>
          <small
            >Mint <code>{{ skip.mint }}</code></small
          >
          <small>{{ date(skip.at) }}</small>
        </li>
      </ul>
      <p v-else>No skipped candidates recorded.</p>
    </details>
  </div>
</template>

<style scoped>
.ledger-heading {
  margin: clamp(0.5rem, 2vw, 2rem) 0 1.5rem;
}
.ledger-heading p {
  color: var(--brand-muted);
  margin: 0;
}
.receipt-list,
.skipped {
  padding: clamp(1rem, 2.4vw, 2rem);
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
}
.lookup,
.receipt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.lookup {
  flex-wrap: wrap;
}
.lookup .p-iconfield {
  width: min(100%, 27rem);
}
.lookup input {
  width: 100%;
  background: var(--brand-surface);
  border: 1px solid var(--brand-muted);
  color: var(--brand-ink);
}
.lookup input::placeholder,
.lookup .p-inputicon {
  color: var(--brand-muted);
}
.lookup span[role],
dt,
small {
  color: var(--brand-muted);
  font-size: 0.875rem;
}
ul {
  margin: 1rem 0 0;
  padding: 0;
  list-style: none;
}
.receipt-row,
.skipped li {
  border-top: 1px solid var(--brand-border);
  padding: 1.1rem 0;
  overflow-wrap: anywhere;
}
li:last-child {
  padding-bottom: 0;
}
.identity {
  flex: 1;
  min-width: 0;
}
.identity a {
  color: var(--brand-accent);
  font-size: 1.25rem;
  font-weight: 700;
}
.identity i {
  font-size: 0.75rem;
}
small code {
  font-size: 0.9em;
}
.forecast-values {
  flex: 1.8;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(10rem, 1.6fr);
  gap: 0.8rem;
  margin: 0;
}
dd {
  margin: 0.25rem 0 0;
  font-size: 1.25rem;
  font-weight: 650;
}
.issue-time dd {
  font-size: 1rem;
}
.skipped {
  margin-top: var(--brand-gap);
  padding-block: 1rem;
}
summary {
  font-weight: 650;
}
.receipt-list > .p-message {
  margin-top: 1rem;
}
@media (max-width: 720px) {
  .receipt-row {
    display: block;
  }
  .forecast-values {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-top: 0.9rem;
  }
  .issue-time {
    grid-column: 1 / -1;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }
  .issue-time dd {
    margin: 0;
  }
}
</style>
