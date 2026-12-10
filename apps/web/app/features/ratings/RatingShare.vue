<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import type { RatingDetail } from '../../api/ratings'
import { forecastText, shareQuery } from './forecast-share'

const props = defineProps<{ detail: RatingDetail }>()
const route = useRoute()
const router = useRouter()
const copied = ref(false)
const manualText = ref('')
const field = ref<HTMLTextAreaElement>()

async function copyForecast(): Promise<void> {
  const { detail } = props
  const { href } = router.resolve({
    name: 'rating',
    params: { id: detail.id },
    query: shareQuery(route.query, detail.analyst.rating.claims.length),
  })
  const url = new URL(window.location.href)
  url.search = ''
  const text = forecastText(detail, new URL(href, url).href)
  copied.value = false
  manualText.value = ''
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
  } catch {
    manualText.value = text
    await nextTick()
    field.value?.focus()
    field.value?.select()
  }
}
</script>
<template>
  <Button label="Copy forecast" icon="pi pi-copy" @click="copyForecast" />
  <span role="status">{{ copied ? 'Forecast copied' : '' }}</span>
  <label v-if="manualText" class="manual-copy">
    Copy the selected forecast text
    <textarea ref="field" :value="manualText" readonly rows="5" />
  </label>
</template>
<style scoped>
.manual-copy,
.manual-copy textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
}
</style>
