<script setup lang="ts">
import { ref, watch } from 'vue'
const props = defineProps<{ imageUrl?: string; initials: string }>()
const failed = ref(false)
watch(
  () => props.imageUrl,
  () => {
    failed.value = false
  },
)
</script>
<template>
  <span class="token-avatar" aria-hidden="true">
    <img
      v-if="imageUrl && !failed"
      :src="imageUrl"
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <template v-else>{{ initials }}</template>
  </span>
</template>
<style scoped>
.token-avatar {
  width: 3rem;
  height: 3rem;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  background: var(--brand-mint);
  color: var(--brand-ink);
  font-weight: 700;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
