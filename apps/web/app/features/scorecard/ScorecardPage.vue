<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { LedgerFeed } from '../../api/ledger'
import { calibrationUrl } from '../../api/calibration'
import { readScorecard, type Scorecard } from '../../api/scorecard'
import ModeIndicator from '../../components/ModeIndicator.vue'
import DataState from '../../components/DataState.vue'
import ScorecardComparison from './ScorecardComparison.vue'
import '../../theme/ratings-home.css'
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
  <div class="scorecard-page">
    <header class="scorecard-header">
      <div>
        <h1>Scorecard</h1>
        <ModeIndicator :mode="feed.mode" />
      </div>
      <div class="version-control">
        <label for="scorecard-version">Methodology</label>
        <select id="scorecard-version" v-model="version">
          <option value="">All versions</option>
          <option v-for="v in versions" :key="v">{{ v }}</option>
        </select>
      </div>
    </header>
    <DataState v-if="error" kind="error" :message="error" retry @retry="retry++" />
    <DataState v-else-if="!scorecard" kind="loading" message="Loading scorecard…" />
    <DataState
      v-else-if="!scorecard.horizons.some((row) => row.total)"
      kind="empty"
      message="No confirmed receipts for this selection."
    />
    <ScorecardComparison v-else :horizons="scorecard.horizons" />
    <a class="calibration" :href="calibrationUrl(version)" download="calibration.json">
      <i class="pi pi-download" aria-hidden="true" /> Download holdout and calibration bins (JSON)
    </a>
    <PublicationArchive :feed="feed" />
  </div>
</template>
<style scoped>
.scorecard-header,
.version-control {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.scorecard-header {
  justify-content: space-between;
  margin: 0.5rem 0 1.4rem;
}
h1 {
  margin: 0;
  font-weight: 570;
}
.version-control {
  font-weight: 650;
  min-width: 0;
  max-width: 100%;
}
select {
  border: 1px solid var(--brand-border);
  border-radius: 2rem;
  background: var(--brand-surface);
  color: var(--brand-ink);
  font: inherit;
  padding: 0.6rem 1rem;
  max-width: 100%;
  min-width: 0;
}
.calibration {
  display: inline-flex;
  align-items: baseline;
  gap: 0.55rem;
  margin: 0.7rem 0 1.3rem;
  padding-block: 0.55rem;
  font-weight: 650;
}
</style>
