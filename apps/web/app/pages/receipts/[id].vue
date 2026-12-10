<script setup lang="ts">
import Screen from '~/features/receipt/ReceiptPage.vue'
const route = useRoute()
definePageMeta({ name: 'receipt', alias: '/receipt/:id' })
</script>
<template><Screen :id="String(route.params.id)" /></template>
