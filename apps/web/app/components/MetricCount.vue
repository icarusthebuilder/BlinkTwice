<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
const props = defineProps<{ value: number }>()
const element = ref<HTMLElement>()
const displayed = ref(props.value)
let frame = 0
let observer: IntersectionObserver | undefined
let preference: MediaQueryList | undefined
function finish(): void {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  displayed.value = props.value
}
onMounted(() => {
  preference = matchMedia('(prefers-reduced-motion: reduce)')
  if (preference.matches || !element.value || !('IntersectionObserver' in window)) return
  preference.addEventListener('change', finish)
  observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return
    observer?.disconnect()
    const start = performance.now()
    function tick(now: number): void {
      const elapsed = Math.min(1, Math.max(0, (now - start) / 450))
      displayed.value = Math.round(props.value * (1 - (1 - elapsed) ** 3))
      if (elapsed < 1) frame = requestAnimationFrame(tick)
    }
    tick(start)
  })
  observer.observe(element.value)
})
watch(() => props.value, finish)
onBeforeUnmount(() => {
  finish()
  preference?.removeEventListener('change', finish)
})
</script>
<template>
  <span ref="element" aria-hidden="true" class="count">{{ displayed }}</span>
  <span class="accessible-count">{{ value }}</span>
</template>
<style scoped>
.count {
  font-variant-numeric: tabular-nums;
}
.accessible-count {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
