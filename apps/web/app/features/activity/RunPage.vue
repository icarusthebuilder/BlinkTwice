<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import type { RunDetail } from '@receipts/contracts/agent-api'
import { readRun } from '../../api/agent'
import { ApiError } from '../../api/http'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { date } from '../../theme/format'
import '../../theme/ratings-home.css'
import RunDecisions from './RunDecisions.vue'
import { discoveryLabel, scanLabel } from './scan-copy'

const props = defineProps<{ id: string }>()
const detail = shallowRef<RunDetail>()
const error = ref('')
const missing = ref(false)
const stages = ['candidates', 'eligible', 'rated', 'confirmed'] as const
let latestRequest = 0

async function refresh(): Promise<void> {
  const request = ++latestRequest
  detail.value = undefined
  error.value = ''
  missing.value = false
  try {
    const result = await readRun(props.id)
    if (request === latestRequest) detail.value = result
  } catch (cause) {
    if (request !== latestRequest) return
    missing.value = cause instanceof ApiError && cause.status === 404
    error.value = missing.value ? 'Scan run not found.' : 'Could not load scan run.'
  }
}
watch(() => props.id, refresh, { immediate: true })
</script>
<template>
  <div class="scan-detail">
    <RouterLink class="back" :to="{ name: 'activity' }"
      ><i class="pi pi-arrow-left" aria-hidden="true" /> All agent activity</RouterLink
    >
    <DataState v-if="error" kind="error" :message="error" :retry="!missing" @retry="refresh" />
    <DataState v-else-if="!detail" kind="loading" message="Loading scan…" />
    <template v-else>
      <header class="scan-cover">
        <div class="identity">
          <h1>Scan #{{ detail.run.id }}</h1>
          <strong class="status">{{ detail.run.status }}</strong>
        </div>
        <div class="metadata">
          <span>Started {{ date(detail.run.startedAt) }}</span
          ><ModeIndicator :mode="detail.mode" />
        </div>
        <p v-if="detail.run.error">{{ scanLabel(detail.run.error) }}</p>
        <dl class="progression" aria-label="Candidate progression">
          <div v-for="stage in stages" :key="stage">
            <dt>{{ stage }}</dt>
            <dd :class="{ unknown: detail.run[stage] == null }">
              {{ detail.run[stage] ?? 'Unavailable' }}
            </dd>
          </div>
        </dl>
      </header>
      <RunDecisions class="board" :decisions="detail.run.decisions" :mode="detail.mode" />
      <section class="board sources">
        <h2>Discovery sources</h2>
        <ul v-if="detail.run.feeds.length">
          <li v-for="feed in detail.run.feeds" :key="feed.source">
            {{ discoveryLabel(feed.source)
            }}<span v-if="feed.issue"> · {{ scanLabel(feed.issue) }}</span>
          </li>
        </ul>
        <p v-else>No discovery sources recorded.</p>
        <details v-if="detail.run.scan || detail.run.feeds.length">
          <summary>Source paths and scan ID</summary>
          <p v-if="detail.run.scan">
            Scan ID <code>{{ detail.run.scan }}</code>
          </p>
          <ul>
            <li v-for="feed in detail.run.feeds" :key="feed.source">
              <code>{{ feed.source }}</code>
            </li>
          </ul>
        </details>
      </section>
    </template>
  </div>
</template>
<style scoped>
.scan-detail {
  display: grid;
  gap: var(--brand-gap);
  overflow-wrap: anywhere;
}
.back {
  justify-self: start;
  font-weight: 650;
  margin-bottom: 0.25rem;
}
.back i {
  font-size: 0.85em;
}
.scan-cover,
.board {
  padding: clamp(1.2rem, 2.8vw, 2.4rem);
}
.scan-cover {
  background: var(--brand-mint);
  border-radius: var(--brand-cover-radius);
}
.identity,
.metadata {
  display: flex;
  gap: 0.6rem 1rem;
  align-items: center;
  flex-wrap: wrap;
}
h1 {
  margin: 0;
}
.status {
  background: var(--brand-ink);
  color: white;
  padding: 0.35rem 0.8rem;
  border-radius: 2rem;
  text-transform: capitalize;
}
.metadata {
  margin-top: 0.65rem;
}
.metadata .mode {
  margin: 0;
  color: var(--brand-ink);
}
.progression {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid currentColor;
  margin: 1.25rem 0 0;
  padding-top: 1rem;
  gap: 0.75rem;
}
.progression dt {
  text-transform: capitalize;
  font-weight: 600;
}
.progression dd {
  font-size: clamp(1.8rem, 3vw, 2.8rem);
  margin: 0.15rem 0 0;
  font-weight: 650;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.progression .unknown {
  font-size: 1.15rem;
}
.board {
  background: var(--brand-surface);
  border-radius: var(--brand-card-radius);
}
.board :deep(h2) {
  margin: 0 0 0.75rem;
  font-size: clamp(1.45rem, 2.4vw, 2rem);
}
.sources ul {
  padding-left: 1.2rem;
  margin: 0.5rem 0;
}
.sources details {
  border-top: 1px solid var(--brand-border);
  margin-top: 1rem;
  padding-top: 0.75rem;
}
summary {
  cursor: pointer;
  width: fit-content;
  color: var(--brand-accent);
  font-weight: 650;
}
@media (max-width: 520px) {
  .progression {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
