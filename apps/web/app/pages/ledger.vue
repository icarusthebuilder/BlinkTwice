<script setup lang="ts">
import Screen from '~/features/ledger/LedgerPage.vue'
import type { LedgerFeed } from '~/api/ledger'
defineProps<{ feed: LedgerFeed }>()
definePageMeta({ name: 'ledger' })
</script>
<template><Screen :feed="feed" /></template>
