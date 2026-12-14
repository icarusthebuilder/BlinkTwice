<script setup lang="ts">
import { ref } from 'vue'
import '../../theme/ratings-home.css'
import RatingsHero from './RatingsHero.vue'
import RatingsOverview from './RatingsOverview.vue'
import RatingsFeedSection from './RatingsFeedSection.vue'
import { useRatingsFeed } from './useRatingsFeed'
const feedSection = ref<InstanceType<typeof RatingsFeedSection>>()
const { result, error, connection, retry } = useRatingsFeed()
</script>

<template>
  <RatingsHero @browse="feedSection?.focusHeading()" />
  <RatingsOverview v-if="result" :ratings="result.items" />
  <RatingsFeedSection
    ref="feedSection"
    :result="result"
    :error="error"
    :connection="connection"
    @retry="retry"
  />
</template>
