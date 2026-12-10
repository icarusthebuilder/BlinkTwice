<script setup lang="ts">
import Screen from '~/features/reviews/ReviewPage.vue'
const route = useRoute()
definePageMeta({ name: 'review' })
</script>
<template><Screen :day="String(route.params.day)" /></template>
