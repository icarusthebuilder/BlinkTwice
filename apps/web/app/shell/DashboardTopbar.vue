<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Drawer from 'primevue/drawer'
import Button from 'primevue/button'
import DashboardNav from './DashboardNav.vue'
import ModeIndicator from '../components/ModeIndicator.vue'
import type { Mode } from '@receipts/contracts/receipts'
defineProps<{ mode?: Mode }>()
const route = useRoute()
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
      ><span class="lens-mark" aria-hidden="true" />BlinkTwice</RouterLink
    >
    <div class="desktop-nav"><DashboardNav /></div>
    <ModeIndicator v-if="mode" :mode="mode" />
  </header>
  <Drawer
    id="mobile-navigation"
    v-model:visible="menuOpen"
    header="Navigation"
    @after-hide="menuTrigger?.focus()"
    ><DashboardNav @navigate="menuOpen = false"
  /></Drawer>
</template>
