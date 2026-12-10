<script setup lang="ts">
import Screen from '~/features/scorecard/ScorecardPage.vue'
import type { LedgerFeed } from '~/api/ledger'
defineProps<{ feed: LedgerFeed }>()
definePageMeta({ name: 'scorecard' })
</script>
<template><Screen :feed="feed" /></template>
