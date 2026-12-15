<script setup lang="ts">
import { ref } from 'vue'
import Button from 'primevue/button'
import type { RatingList } from '@receipts/contracts/rating-api'
import type { FeedConnection } from '../../api/useAgentFeed'
import ModeIndicator from '../../components/ModeIndicator.vue'
import DataState from '../../components/DataState.vue'
import RatingFeedRow from './RatingFeedRow.vue'
defineProps<{ result?: RatingList; connection: FeedConnection; error: string }>()
defineEmits<{ retry: [] }>()
const feedHeading = ref<HTMLHeadingElement>()
function focusHeading(): void {
  feedHeading.value?.focus()
}
defineExpose({ focusHeading })
</script>

<template>
  <div class="feed-heading">
    <div>
      <h2 ref="feedHeading" tabindex="-1">Latest ratings</h2>
      <ModeIndicator v-if="result" :mode="result.mode" />
    </div>
    <p class="feed-status" role="status">
      Feed · {{ connection }}
      <Button
        v-if="!error && (connection === 'Disconnected' || connection === 'Reconnecting')"
        label="Retry"
        size="small"
        text
        @click="$emit('retry')"
      />
    </p>
  </div>
  <DataState v-if="error" kind="error" :message="error" retry @retry="$emit('retry')" />
  <DataState v-if="!result && !error" kind="loading" message="Loading ratings…" />
  <DataState
    v-else-if="result && !result.items.length"
    kind="empty"
    message="No v2 ratings have been issued yet."
  />
  <section v-else-if="result" class="ledger-panel rating-feed panel-reveal" aria-label="Latest v2 ratings">
    <RatingFeedRow
      v-for="rating in result.items"
      :key="rating.id"
      :rating="rating"
      :mode="result.mode"
    />
  </section>
</template>
