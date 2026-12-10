<script setup lang="ts">
import DashboardLayout from './shell/DashboardLayout.vue'
</script>
<template>
  <DashboardLayout v-slot="{ feed }"
    ><NuxtPage :page-key="(route) => route.path" v-bind="feed ? { feed } : {}"
  /></DashboardLayout>
</template>
