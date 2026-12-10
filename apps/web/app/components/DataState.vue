<script setup lang="ts">
import Button from 'primevue/button'
import Message from 'primevue/message'
defineProps<{ message: string; kind: 'loading' | 'empty' | 'error'; retry?: boolean }>()
defineEmits<{ retry: [] }>()
</script>
<template>
  <Message
    :severity="kind === 'error' ? 'error' : 'secondary'"
    :role="kind === 'error' ? 'alert' : 'status'"
    >{{ message }} <Button v-if="retry" label="Retry" size="small" text @click="$emit('retry')"
  /></Message>
</template>
