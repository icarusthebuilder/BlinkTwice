<script setup lang="ts">
import Screen from '~/features/ratings/RatingPage.vue'
const route = useRoute()
definePageMeta({ name: 'rating' })
</script>
<template><Screen :id="String(route.params.id)" /></template>
