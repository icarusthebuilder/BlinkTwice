<script setup lang="ts">
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { date } from '../../theme/format'
import { useActivityFeed } from './useActivityFeed'
import { useRunHistory } from './useRunHistory'
const { history, error, refresh, runFinished } = useRunHistory()
const { rows, connection } = useActivityFeed(runFinished)
</script>
<template>
  <h1 class="optical-title">Agent activity</h1>
  <ModeIndicator v-if="history" :mode="history.mode" />
  <section aria-labelledby="scan-history">
    <h2 id="scan-history">Scan history</h2>
    <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
    <DataState v-else-if="!history" kind="loading" message="Loading scans…" />
    <DataState v-else-if="!history.items.length" kind="empty" message="No scans recorded yet." />
    <ul v-if="history?.items.length" class="activity-list">
      <li v-for="run in history.items" :key="run.id">
        <RouterLink :to="{ name: 'scan-run', params: { id: run.id } }"
          >Scan #{{ run.id }}</RouterLink
        >
        <span>{{ date(run.startedAt) }} · {{ run.status }}</span>
        <small>Candidates {{ run.candidates ?? '—' }} · Confirmed {{ run.confirmed }}</small>
      </li>
    </ul>
  </section>
  <section aria-labelledby="activity-stream">
    <h2 id="activity-stream">Recent activity</h2>
    <p role="status">Feed · {{ connection }}</p>
    <p v-if="connection === 'Connected' && !rows.length">No events received yet.</p>
    <ol v-if="rows.length" class="activity-list">
      <li v-for="row in rows" :key="row.cursor">
        <RouterLink :to="row.to">{{ row.title }}</RouterLink>
        <small>{{ row.mode === 'demo' ? 'Synthetic replay' : 'Live' }} · {{ row.summary }}</small>
      </li>
    </ol>
  </section>
</template>
