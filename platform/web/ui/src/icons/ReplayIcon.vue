<template>
  <svg :width="size" :height="size" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path
      d="M2.3 2.2v2.9h2.9M2.6 5.1a4.9 4.9 0 1 1-.4 3.1"
      stroke="currentColor"
      stroke-width="1.1"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M5.9 5.1v3.8l3.1-1.9Z" fill="currentColor" />
  </svg>
</template>

<script setup lang="ts">
/**
 * `ReplayIcon` — a decorative play mark inside an arrow going back round, for a
 * button that plays something again. It draws in `currentColor` and is hidden
 * from assistive tech: the button carries the name.
 */
withDefaults(
  defineProps<{
    /** Rendered width and height in px. */
    size?: number
  }>(),
  { size: 14 },
)
</script>
