<template>
  <svg :width="size" :height="size" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path
      d="M6.6 7.4 12 2M9.2 4.8l1.9 1.9M7.4 9.7a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 1 1 5.4 0Z"
      stroke="currentColor"
      stroke-width="0.95"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<script setup lang="ts">
/**
 * `KeyIcon` — a decorative door key, for the button that opens the key to a
 * map's symbols. It draws in `currentColor` and is hidden from assistive tech:
 * the button carries the name.
 */
withDefaults(
  defineProps<{
    /** Rendered width and height in px. */
    size?: number
  }>(),
  { size: 14 },
)
</script>
