<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { LedgerFeed } from '../../api/ledger'
import { calibrationUrl } from '../../api/calibration'
import { readScorecard, type Scorecard } from '../../api/scorecard'
import DataState from '../../components/DataState.vue'
import { percent } from '../../theme/format'
import PublicationArchive from './PublicationArchive.vue'

const props = defineProps<{ feed: LedgerFeed }>()
const version = ref('')
const retry = ref(0)
const scorecard = shallowRef<Scorecard>()
const error = ref('')
const versions = computed(() => [...new Set(props.feed.entries.map((entry) => entry.version))])

watch(
  [version, retry, () => props.feed],
  async ([selectedVersion], previous, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    if (selectedVersion !== previous[0]) scorecard.value = undefined
    error.value = ''
    try {
      const result = await readScorecard(selectedVersion, controller.signal)
      if (!controller.signal.aborted) scorecard.value = result
    } catch {
      if (!controller.signal.aborted) error.value = 'Could not load the scorecard.'
    }
  },
  { immediate: true },
)
</script>
<template>
  <h1>Scorecard</h1>
  <label for="scorecard-version">Methodology </label>
  <select id="scorecard-version" v-model="version">
    <option value="">All versions</option>
    <option v-for="v in versions" :key="v">{{ v }}</option>
  </select>
  <DataState v-if="error" kind="error" :message="error" retry @retry="retry++" />
  <DataState v-else-if="!scorecard" kind="loading" message="Loading scorecard…" />
  <DataState
    v-else-if="!scorecard.horizons.some((row) => row.total)"
    kind="empty"
    message="No confirmed receipts for this selection."
  />
  <div v-else class="grid">
    <article v-for="row in scorecard.horizons" :key="row.horizon">
      <h2>{{ row.horizon }} hours</h2>
      <strong class="number">{{ row.meanBrier?.toFixed(3) ?? '—' }}</strong>
      <p>Mean Brier loss · lower is better</p>
      <dl>
        <dt>Scored / unresolved / pending</dt>
        <dd>{{ row.scored }} / {{ row.unresolved }} / {{ row.pending }}</dd>
        <dt>BlinkTwice accuracy</dt>
        <dd>
          {{ row.agentAccuracy === null ? '—' : percent(row.agentAccuracy) }} ({{
            row.agentCorrect
          }}/{{ row.matched }})
        </dd>
        <dt>GT benchmark accuracy</dt>
        <dd>
          {{ row.benchmarkAccuracy === null ? '—' : percent(row.benchmarkAccuracy) }} ({{
            row.benchmarkCorrect
          }}/{{ row.matched }})
        </dd>
        <dt>Wins / losses / ties</dt>
        <dd>{{ row.wins }} / {{ row.losses }} / {{ row.ties }}</dd>
        <dt>Scored without GT benchmark</dt>
        <dd>{{ row.missingBenchmark }}</dd>
      </dl>
    </article>
  </div>
  <a :href="calibrationUrl(version)">Inspect chronological holdout and calibration bins</a>
  <PublicationArchive :feed="feed" />
</template>
