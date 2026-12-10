<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import RiskGrade from '../../components/RiskGrade.vue'
import DataState from '../../components/DataState.vue'
import type { LedgerFeed } from '../../api/ledger'
import { percent, date } from '../../theme/format'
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
  props.feed.entries.filter((e) =>
    (e.name + ' ' + e.mint).toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
)
</script>
<template>
  <h1>Forecast ledger</h1>
  <p class="intro">Solana token risk at issuance, with a public record of every outcome.</p>
  <section class="ledger-panel">
    <div class="tools">
      <strong>{{ entries.length }} {{ entries.length === 1 ? 'receipt' : 'receipts' }}</strong
      ><IconField
        ><InputIcon class="pi pi-search" /><InputText
          v-model="search"
          type="search"
          aria-label="Find a token or mint"
          placeholder="Find a token or mint"
      /></IconField>
    </div>
    <DataTable :value="entries" data-key="id" :table-style="{ minWidth: '40rem' }">
      <Column header="Token / receipt"
        ><template #body="{ data }"
          ><RouterLink class="token-link" :to="{ name: 'receipt', params: { id: data.id } }">{{
            data.name
          }}</RouterLink
          ><small>{{ data.id.slice(0, 12) }}</small></template
        ></Column
      >
      <Column header="Grade"
        ><template #body="{ data }"><RiskGrade :grade="data.grade" /></template
      ></Column>
      <Column v-for="h in [6, 24] as const" :key="h" :header="h + 'h risk'"
        ><template #body="{ data }">{{ percent(data.estimates[h]) }}</template></Column
      >
      <Column header="Issued"
        ><template #body="{ data }">{{ date(data.start) }}</template></Column
      >
      <template #empty
        ><DataState
          kind="empty"
          :message="search ? 'No matching receipts.' : 'Waiting for the first confirmed forecast.'"
      /></template>
    </DataTable>
  </section>
  <details>
    <summary>Skipped candidates ({{ feed.skips.length }})</summary>
    <p v-for="s in feed.skips" :key="s.mint + '-' + s.at">{{ s.mint }} · {{ s.reason }}</p>
  </details>
</template>
