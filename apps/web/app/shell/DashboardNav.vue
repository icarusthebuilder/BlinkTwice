<script setup lang="ts">
import { useRoute } from 'vue-router'
const route = useRoute()
defineEmits<{ navigate: [] }>()
const links = [
  { name: 'ratings', label: 'Ratings', icon: 'pi-receipt' },
  { name: 'market', label: 'Live pools', icon: 'pi-globe' },
  { name: 'activity', label: 'Agent activity', icon: 'pi-history' },
  { name: 'track-record', label: 'Track record', icon: 'pi-chart-line' },
  { name: 'ledger', label: 'Ledger', icon: 'pi-book' },
  { name: 'scorecard', label: 'Scorecard', icon: 'pi-chart-bar' },
]
</script>
<template>
  <nav aria-label="Dashboard">
    <RouterLink
      v-for="link in links"
      :key="link.name"
      :to="{ name: link.name }"
      :class="{
        selected:
          route.name === link.name ||
          (link.name === 'track-record' && (route.name === 'review' || route.name === 'reviews')) ||
          (link.name === 'activity' && route.name === 'scan-run') ||
          (link.name === 'ratings' && route.name === 'rating') ||
          (link.name === 'ledger' && route.name === 'receipt'),
      }"
      @click="$emit('navigate')"
      ><i aria-hidden="true" class="pi" :class="link.icon" />{{ link.label }}</RouterLink
    >
  </nav>
</template>
