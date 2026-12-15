<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import type { RunDetail } from '@receipts/contracts/agent-api'
import { readRun } from '../../api/agent'
import { ApiError } from '../../api/http'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { date } from '../../theme/format'
const props = defineProps<{ id: string }>()
const detail = shallowRef<RunDetail>()
const error = ref('')
const missing = ref(false)
async function refresh(): Promise<void> {
  error.value = ''
  try {
    detail.value = await readRun(props.id)
  } catch (cause) {
    missing.value = cause instanceof ApiError && cause.status === 404
    error.value = missing.value ? 'Scan run not found.' : 'Could not load scan run.'
  }
}
void refresh()
</script>
<template>
  <RouterLink :to="{ name: 'activity' }">All agent activity</RouterLink>
  <DataState v-if="error" kind="error" :message="error" :retry="!missing" @retry="refresh" />
  <DataState v-else-if="!detail" kind="loading" message="Loading scan…" />
  <section v-else class="sheet activity-detail">
    <h1 class="optical-title">Scan #{{ detail.run.id }}</h1>
    <ModeIndicator :mode="detail.mode" />
    <p>{{ date(detail.run.startedAt) }} · {{ detail.run.status }}</p>
    <p v-if="detail.run.error">{{ detail.run.error }}</p>
    <p>
      Candidates {{ detail.run.candidates ?? '—' }} · Eligible {{ detail.run.eligible ?? '—' }} ·
      Rated {{ detail.run.rated }} · Confirmed {{ detail.run.confirmed }}
    </p>
    <h2>Discovery sources</h2>
    <ul v-if="detail.run.feeds.length">
      <li v-for="feed in detail.run.feeds" :key="feed.source">
        {{ feed.source }}<span v-if="feed.issue"> · {{ feed.issue }}</span>
      </li>
    </ul>
    <p v-else>No discovery sources recorded.</p>
    <h2>Candidate decisions</h2>
    <p v-if="!detail.run.decisions.length">No candidate decisions recorded.</p>
    <ul v-else class="activity-list">
      <li v-for="(decision, index) in detail.run.decisions" :key="index">
        <strong>{{ decision.outcome.replaceAll('_', ' ') }}</strong>
        <p>
          Mint <code>{{ decision.mint }}</code><br />Pool <code>{{ decision.pool }}</code>
        </p>
        <small>Source · {{ decision.source }}</small>
        <p v-if="decision.reason">{{ decision.reason }}</p>
        <p v-if="decision.analystMode">
          {{
            decision.analystMode === 'fallback'
              ? 'Deterministic fallback'
              : decision.analystMode === 'codex'
                ? 'Codex'
                : 'Claude'
          }}<span v-if="decision.fallbackReason"> · {{ decision.fallbackReason }}</span>
        </p>
        <RouterLink
          v-if="decision.receipt"
          :to="{ name: 'rating', params: { id: decision.receipt } }"
          >Open receipt</RouterLink
        >
      </li>
    </ul>
  </section>
</template>
