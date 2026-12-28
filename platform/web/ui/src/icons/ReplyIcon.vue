<template>
  <svg :width="size" :height="size" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path
      d="M5.6 2.8 2.2 6.2l3.4 3.4M2.6 6.2h5.2a4 4 0 0 1 4 4v1"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<script setup lang="ts">
/**
 * `ReplyIcon` — a decorative arrow turning back, for a button that answers a
 * message. It draws in `currentColor` and is hidden from assistive tech: the
 * button carries the name.
 */
withDefaults(
  defineProps<{
    /** Rendered width and height in px. */
    size?: number
  }>(),
  { size: 14 },
)
</script>
