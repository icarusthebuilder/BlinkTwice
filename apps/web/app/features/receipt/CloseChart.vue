<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import type { Candle } from '@receipts/contracts/receipts'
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
}
onMounted(() => {
  observer = new ResizeObserver(draw)
  observer.observe(canvas.value!)
  draw()
})
onUnmounted(() => observer.disconnect())
</script>
<template>
  <figure>
    <canvas
      ref="canvas"
      style="width: 100%; height: 145px"
      :aria-label="hours + '-hour closing prices and collapse threshold'"
      role="img"
    ></canvas>
    <figcaption>
      Five-minute closes over {{ hours }} hours. The dashed line marks the collapse threshold ({{
        reference * 0.3
      }}
      USD). Each candle’s timestamp and close appear below.
    </figcaption>
  </figure>
</template>
