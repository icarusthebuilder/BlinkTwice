<script setup lang="ts">
import Screen from '~/features/activity/RunPage.vue'
const route = useRoute()
definePageMeta({ name: 'scan-run' })
</script>
<template><Screen :id="String(route.params.id)" /></template>
