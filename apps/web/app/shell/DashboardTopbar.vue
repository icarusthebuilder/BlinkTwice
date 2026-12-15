<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Drawer from 'primevue/drawer'
import Button from 'primevue/button'
import RobotBrand from './RobotBrand.vue'
import DashboardNav from './DashboardNav.vue'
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
    />
    <RobotBrand />
    <div class="desktop-nav"><DashboardNav /></div>
  </header>
  <Drawer
    id="mobile-navigation"
    v-model:visible="menuOpen"
    header="Navigation"
    @after-hide="menuTrigger?.focus()"
    ><DashboardNav @navigate="menuOpen = false"
  /></Drawer>
</template>
