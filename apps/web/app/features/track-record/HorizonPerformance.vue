<script setup lang="ts">
import type { Horizon } from '@receipts/contracts/receipts'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import { readTrackRecord } from '../../api/track-record'
import { percent } from '../../theme/format'
import { usdc } from '../ratings/rating-format'
import { useRatingRequest } from '../ratings/useRatingRequest'
import PerformanceTables from './PerformanceTables.vue'
import { formatLoss } from './format-loss'

const props = defineProps<{ horizon: Horizon }>()
const { result, error, refresh } = useRatingRequest(
  () => readTrackRecord(props.horizon),
  'Could not load the track record.',
)
void refresh()
</script>

<template>
  <DataState v-if="error" kind="error" :message="error" retry @retry="refresh" />
  <DataState v-else-if="!result" kind="loading" message="Loading track record…" />
  <section v-else :aria-label="horizon + 'h track record'">
    <div class="report-summary">
      <div class="sample">
        <ModeIndicator :mode="result.mode" />
        <h2>
          {{ result.counts.scored }} of {{ result.counts.rated }} forecasts scored at {{ horizon }}h
        </h2>
        <p>{{ result.counts.pending }} pending · {{ result.counts.unresolved }} unresolved</p>
        <p v-if="!result.counts.scored">No scored forecasts yet.</p>
        <p v-else-if="result.counts.scored === 1">
          Only one forecast contributes to this comparison.
        </p>
      </div>
      <div class="paired">
        <h3>Mean Brier loss</h3>
        <p>Lower is better. Both means use the same scored forecasts.</p>
        <dl class="score-pair">
          <div>
            <dt>BlinkTwice forecast</dt>
            <dd>{{ formatLoss(result.agent) }}</dd>
          </div>
          <div>
            <dt>GT benchmark</dt>
            <dd>{{ formatLoss(result.benchmark) }}</dd>
          </div>
        </dl>
        <p>
          BlinkTwice converts CoinGecko’s GT Score to a collapse probability for the benchmark. A dash
          means unavailable.
        </p>
      </div>
    </div>
    <dl class="report-stats">
      <div>
        <dt>Skill vs benchmark</dt>
        <dd>{{ result.skill === null ? '—' : percent(result.skill) }}</dd>
      </div>
      <div>
        <dt>Wins / ties / losses</dt>
        <dd>
          {{ result.comparison.wins }} / {{ result.comparison.ties }} /
          {{ result.comparison.losses }}
        </dd>
      </div>
      <div>
        <dt>{{ result.mode === 'demo' ? 'Simulated payout' : 'Paid out' }}</dt>
        <dd>{{ usdc(result.paidMicros) }}</dd>
      </div>
    </dl>
    <PerformanceTables :record="result" />
  </section>
</template>
