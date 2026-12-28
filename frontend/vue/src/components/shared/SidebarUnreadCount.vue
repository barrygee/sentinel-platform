<template>
  <span class="sidebar-unread-count" aria-hidden="true">{{ shownCount }}</span>
</template>

<script setup lang="ts">
/**
 * How many messages are unread, in the corner of a rail button. Decorative: the
 * button's accessible name has the exact count.
 */
import { computed } from 'vue'

/** The most that fits in the corner. */
const LARGEST_SHOWN = 99

const props = defineProps<{ count: number }>()

const shownCount = computed(() =>
  props.count > LARGEST_SHOWN ? `${LARGEST_SHOWN}+` : `${props.count}`,
)
</script>

<style scoped>
.sidebar-unread-count {
  position: absolute;
  top: 2px;
  right: 2px;
  box-sizing: border-box;
  min-width: 14px;
  padding: 0 3px;
  background: var(--accent);
  color: var(--accent-ink);
  font-family: var(--font-primary);
  font-size: 9px;
  font-weight: 600;
  line-height: 14px;
  text-align: center;
  pointer-events: none;
}
</style>
