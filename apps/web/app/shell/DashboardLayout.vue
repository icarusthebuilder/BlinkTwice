<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Drawer from 'primevue/drawer'
import Button from 'primevue/button'
import DashboardNav from './DashboardNav.vue'
import ModeIndicator from '../components/ModeIndicator.vue'
import DataState from '../components/DataState.vue'
import { useLedgerFeed } from '../features/ledger/useLedgerFeed'
const route = useRoute()
const usesFeed = computed(() => route.name === 'ledger' || route.name === 'scorecard')
const { feed, error, refresh } = useLedgerFeed(usesFeed)
const menuOpen = ref(false)
const menuTrigger = ref<HTMLButtonElement>()
function openMenu(event: MouseEvent): void {
  menuTrigger.value = event.currentTarget as HTMLButtonElement
  menuOpen.value = true
}
watch(
  () => route.path,
  () => {
    menuOpen.value = false
  },
)
</script>
<template>
  <div class="layout-wrapper">
    <header class="layout-topbar">
      <Button
        class="menu-toggle"
        icon="pi pi-bars"
        aria-label="Open navigation"
        :aria-expanded="menuOpen"
        aria-controls="mobile-navigation"
        text
        @click="openMenu"
      /><RouterLink class="brand" to="/"
        ><i class="pi pi-receipt" aria-hidden="true" />Receipts</RouterLink
      ><ModeIndicator v-if="usesFeed && feed" :mode="feed.mode" />
    </header>
    <aside class="layout-sidebar"><DashboardNav /></aside>
    <Drawer
      id="mobile-navigation"
      v-model:visible="menuOpen"
      header="Navigation"
      @after-hide="menuTrigger?.focus()"
      ><DashboardNav @navigate="menuOpen = false"
    /></Drawer>
    <div class="layout-main-container">
      <main class="layout-main">
        <DataState
          v-if="error && usesFeed"
          kind="error"
          :message="error"
          retry
          @retry="refresh"
        />
        <slot v-if="!usesFeed || feed" :feed="usesFeed ? feed : undefined" />
        <DataState v-else-if="!error" kind="loading" message="Loading receipts?" />
      </main>
      <footer>
        Market data integration · <a href="https://www.coingecko.com/en/api">CoinGecko API</a>
      </footer>
    </div>
  </div>
</template>
