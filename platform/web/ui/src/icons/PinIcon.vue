<template>
  <svg :width="size" :height="size" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path
      d="M4.5 1.5h5M5.5 1.5v4L3.5 8h7l-2-2.5v-4M7 8v4.5"
      stroke="currentColor"
      stroke-width="1.1"
      stroke-linecap="square"
      stroke-linejoin="miter"
    />
    <path v-if="isCrossedOut" d="M2 2l10 10" stroke="currentColor" stroke-width="1.1" />
  </svg>
</template>

<script setup lang="ts">
/**
 * `PinIcon` — a decorative drawing pin, for the button that pins something in
 * place, or crossed out for the one that lets it go. It draws in `currentColor`
 * and is hidden from assistive tech: the button carries the name.
 */
withDefaults(
  defineProps<{
    /** Rendered width and height in px. */
    size?: number
    /** Whether it is the pin of a button that unpins. */
    isCrossedOut?: boolean
  }>(),
  { size: 14, isCrossedOut: false },
)
</script>
