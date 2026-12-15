<script setup lang="ts">
import { computed } from 'vue'
import '../../theme/ratings-home.css'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { date } from '../../theme/format'
import { useActivityFeed } from './useActivityFeed'
import { useRunHistory } from './useRunHistory'

const { history, error, refresh, runFinished } = useRunHistory()
const { rows, connection } = useActivityFeed(runFinished)
const modes = computed(() => new Set(rows.value.map((row) => row.mode)))
const stages = ['candidates', 'eligible', 'rated', 'confirmed'] as const
</script>
<template>
  <header class="activity-heading">
    <h1>Agent activity</h1>
    <ModeIndicator v-if="history" :mode="history.mode" />
  </header>
  <section
    class="history-board"
    :class="{ 'panel-reveal': history }"
    aria-labelledby="scan-history"
  >
    <h2 id="scan-history">Scan history</h2>
    <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
    <DataState v-else-if="!history" kind="loading" message="Loading scans…" />
    <DataState v-else-if="!history.items.length" kind="empty" message="No scans recorded yet." />
    <ul v-if="history?.items.length" class="scans">
      <li v-for="run in history.items" :key="run.id">
        <div class="scan-identity">
          <RouterLink :to="{ name: 'scan-run', params: { id: run.id } }">
            Scan #{{ run.id }} <i class="pi pi-arrow-up-right" aria-hidden="true" />
          </RouterLink>
          <small>Started {{ date(run.startedAt) }}</small>
        </div>
        <span class="run-status">{{ run.status }}</span>
        <dl class="stages">
          <div v-for="stage in stages" :key="stage">
            <dt>{{ stage }}</dt>
            <dd>{{ run[stage] ?? 'Unavailable' }}</dd>
          </div>
        </dl>
      </li>
    </ul>
  </section>
  <section
    class="event-board"
    :class="{ 'panel-reveal': rows.length }"
    aria-labelledby="activity-stream"
  >
    <header>
      <div>
        <h2 id="activity-stream">Recent activity</h2>
        <small v-if="modes.size === 1">{{
          modes.has('demo') ? 'Demo activity' : 'Live activity'
        }}</small>
      </div>
      <span role="status" class="connection" :class="{ connected: connection === 'Connected' }">
        Feed · {{ connection }}
      </span>
    </header>
    <p v-if="connection === 'Connected' && !rows.length">No events received yet.</p>
    <ol v-if="rows.length" class="events">
      <li v-for="row in rows" :key="row.cursor">
        <RouterLink :to="row.to"
          >{{ row.title }} <i class="pi pi-arrow-up-right" aria-hidden="true"
        /></RouterLink>
        <span>{{ row.summary }}</span>
        <small v-if="modes.size > 1">{{ row.mode === 'demo' ? 'Synthetic replay' : 'Live' }}</small>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.activity-heading {
  padding: clamp(1.4rem, 3vw, 2.4rem);
  border-radius: var(--brand-cover-radius);
  background: var(--brand-mint);
}
.activity-heading .mode {
  color: var(--brand-ink);
}
.history-board,
.event-board {
  padding: clamp(1rem, 2.4vw, 2rem);
  margin-top: var(--brand-gap);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
}
h2 {
  margin: 0;
  font-size: clamp(1.45rem, 2.4vw, 2rem);
}
.scans,
.events {
  list-style: none;
  padding: 0;
  margin: 1rem 0 0;
}
.scans li,
.events li {
  display: grid;
  align-items: center;
  gap: 1rem;
  padding: 1rem 0;
  border-top: 1px solid var(--brand-border);
  overflow-wrap: anywhere;
}
.scans li {
  grid-template-columns: minmax(13rem, 1.15fr) minmax(6rem, 0.6fr) minmax(0, 2.6fr);
}
.scans li:last-child,
.events li:last-child {
  padding-bottom: 0;
}
.scan-identity small {
  display: block;
}
small,
dt,
.connection {
  color: var(--brand-muted);
  font-size: 0.85rem;
}
a {
  color: var(--brand-accent);
  font-weight: 700;
  text-underline-offset: 0.2em;
}
.scan-identity a {
  font-size: 1.2rem;
}
.scan-identity i {
  font-size: 0.8rem;
}
.run-status,
dt {
  text-transform: capitalize;
}
.stages {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;
}
.stages div {
  padding-left: 0.75rem;
  border-left: 1px solid var(--brand-border);
}
dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  font-size: 1.15rem;
  font-weight: 650;
}
.stages div:last-child dd {
  color: var(--brand-accent);
}
.event-board header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.connection::before {
  content: '';
  display: inline-block;
  width: 0.55rem;
  height: 0.55rem;
  margin-right: 0.35rem;
  border-radius: 50%;
  border: 1px solid currentColor;
}
.connected::before {
  background: var(--brand-accent);
  border-color: var(--brand-accent);
}
.events li {
  grid-template-columns: minmax(11rem, 1.3fr) minmax(0, 2fr) auto;
  padding-block: 0.8rem;
}
.events a {
  text-decoration: none;
}
.events a:hover {
  color: var(--brand-ink);
}
.events i {
  font-size: 0.7em;
}
.events li span {
  font-size: 0.95rem;
}
@media (max-width: 850px) {
  .scans li {
    grid-template-columns: 1fr auto;
  }
  .stages {
    grid-column: 1 / -1;
  }
}
@media (max-width: 600px) {
  .stages {
    gap: 0.25rem;
  }
  .stages div {
    padding-left: 0.3rem;
  }
  dt {
    font-size: 0.76rem;
  }
  dd {
    font-size: 1rem;
  }
  .events li {
    grid-template-columns: 1fr auto;
    gap: 0.2rem 0.5rem;
  }
  .events li span {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
