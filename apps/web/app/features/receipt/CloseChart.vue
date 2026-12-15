<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Candle } from '@receipts/contracts/receipts'
import { date } from '../../theme/format'
import { priceUsd } from './price-format'
const props = defineProps<{ candles: Candle[]; reference: number; start: number; hours: number }>()
const canvas = ref<HTMLCanvasElement>()
let observer: ResizeObserver
function draw(): void {
  if (!canvas.value) return
  const ctx = canvas.value.getContext('2d')
  if (!ctx) return
  const width = canvas.value.clientWidth,
    height = 145,
    dpr = devicePixelRatio || 1
  canvas.value.width = width * dpr
  canvas.value.height = height * dpr
  ctx.scale(dpr, dpr)
  const ceiling = Math.max(props.reference, ...props.candles.map((c) => c[1])) * 1.05
  const y = (price: number): number => height - 8 - (price / ceiling) * (height - 16)
  ctx.fillStyle = '#eef5f7'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#9e470b'
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(0, y(props.reference * 0.3))
  ctx.lineTo(width, y(props.reference * 0.3))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.strokeStyle = '#12656e'
  ctx.lineWidth = 2
  ctx.beginPath()
  let previous = -1
  for (const [time, price] of props.candles) {
    const x = ((time + 300 - props.start) / (props.hours * 3600)) * width
    if (time === previous + 300) ctx.lineTo(x, y(price))
    else ctx.moveTo(x, y(price))
    previous = time
  }
  ctx.stroke()
  ctx.font = '12px sans-serif'
  for (const price of [props.reference, props.reference * 0.3]) {
    const label = priceUsd(price)
    const labelY = Math.min(height - 2, Math.max(14, y(price) - 3))
    ctx.fillStyle = '#eef5f7'
    ctx.fillRect(2, labelY - 11, ctx.measureText(label).width + 4, 14)
    ctx.fillStyle = '#182323'
    ctx.fillText(label, 4, labelY)
  }
}
onMounted(() => {
  observer = new ResizeObserver(draw)
  observer.observe(canvas.value!)
  draw()
})
watch(() => [props.candles, props.reference, props.hours, props.start], draw)
onUnmounted(() => observer.disconnect())
</script>
<template>
  <figure>
    <div class="legend">
      <span>Closing price (USD)</span
      ><span>Collapse threshold {{ priceUsd(reference * 0.3) }}</span>
    </div>
    <canvas
      ref="canvas"
      style="width: 100%; height: 145px"
      :aria-label="hours + '-hour closing prices and collapse threshold'"
      role="img"
    ></canvas>
    <figcaption>
      <div class="axis">
        <span>{{ date(start) }}</span
        ><span>{{ date(start + hours * 3600) }}</span>
      </div>
      Recorded closes ranged from {{ priceUsd(Math.min(...candles.map((c) => c[1]))) }} to
      {{ priceUsd(Math.max(...candles.map((c) => c[1]))) }}. Gaps indicate missing observations.
    </figcaption>
  </figure>
</template>
<style scoped>
.legend,
.axis {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.85rem;
}
.legend span::before {
  content: '';
  display: inline-block;
  width: 1rem;
  border-top: 2px solid #12656e;
  margin-right: 0.35rem;
  vertical-align: middle;
}
.legend span:last-child::before {
  border-top: 2px dashed #9e470b;
}
.axis {
  margin-bottom: 0.5rem;
}
</style>
