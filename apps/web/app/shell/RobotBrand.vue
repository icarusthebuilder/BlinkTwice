<script setup lang="ts">
import { ref } from 'vue'
const blinking = ref(false)
function blink(): void {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) blinking.value = true
}
</script>
<template>
  <RouterLink
    class="brand"
    to="/"
    aria-label="BlinkTwice home"
    :class="{ blinking }"
    @pointerenter="blink"
    @pointerdown="blink"
    @focus="blink"
    @animationend="blinking = false"
    @animationcancel="blinking = false"
  >
    <svg viewBox="0 0 74 46" width="51" height="32" aria-hidden="true">
      <defs>
        <linearGradient id="ceramic-shell" x2=".35" y2="1" gradientUnits="objectBoundingBox">
          <stop stop-color="#fffdf5" />
          <stop offset=".48" stop-color="#eee9dc" />
          <stop offset="1" stop-color="#bdb8ab" />
        </linearGradient>
        <radialGradient id="camera-glass" cx=".35" cy=".25" r=".8">
          <stop stop-color="#9d9caa" />
          <stop offset=".35" stop-color="#494350" />
          <stop offset=".76" stop-color="#101619" />
          <stop offset="1" stop-color="#5a605b" />
        </radialGradient>
      </defs>
      <path
        d="M37 2C58 2 70 6 72 21c2 15-10 23-35 23S1 38 2 23C3 8 15 2 37 2Z"
        fill="url(#ceramic-shell)"
        stroke="#87867c"
        stroke-width="1.4"
      />
      <path
        d="M37 8c18 0 27 3 28 15 1 11-8 15-28 15S9 34 9 23 19 8 37 8Z"
        fill="#282927"
        stroke="#ada99e"
        stroke-width="1.5"
      />
      <g transform="translate(23 23)">
        <ellipse rx="9" ry="10" fill="#141619" stroke="#797568" stroke-width="1.6" />
        <g class="camera-lens">
          <ellipse rx="7.5" ry="8.5" fill="url(#camera-glass)" />
          <circle r="4.3" fill="#12151a" />
          <ellipse
            cx="-2.6"
            cy="-4"
            rx="2.1"
            ry="1.3"
            transform="rotate(-16)"
            fill="#fff"
            opacity=".92"
          />
        </g>
      </g>
      <g transform="translate(51 23)">
        <ellipse rx="9" ry="10" fill="#141619" stroke="#797568" stroke-width="1.6" />
        <g class="camera-lens">
          <ellipse rx="7.5" ry="8.5" fill="url(#camera-glass)" />
          <circle r="4.3" fill="#12151a" />
          <ellipse
            cx="-2.6"
            cy="-4"
            rx="2.1"
            ry="1.3"
            transform="rotate(-16)"
            fill="#fff"
            opacity=".92"
          />
        </g>
      </g>
    </svg>
    <span>BlinkTwice</span>
  </RouterLink>
</template>
<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .blinking .camera-lens {
    animation: camera-blink 600ms ease-in-out;
  }
}
@keyframes camera-blink {
  0%,
  38%,
  66%,
  100% {
    transform: scaleY(1);
  }
  20%,
  52% {
    transform: scaleY(0.08);
  }
}
</style>
