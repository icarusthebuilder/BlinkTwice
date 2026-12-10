<script setup lang="ts">
import Tag from 'primevue/tag'
defineProps<{ grade: string }>()
</script>
<template>
  <Tag
    :value="grade"
    :severity="
      grade.startsWith('A')
        ? 'success'
        : grade.startsWith('B')
          ? 'info'
          : grade === 'D'
            ? 'danger'
            : 'warn'
    "
  />
</template>
