import { computed } from 'vue'
import { getCapability } from '@sentinel/shell-api/shell/capabilities'

/** The `receivers` capability for a component; `available` is false in an app without the radio hub. */
export function useReceivers() {
  const receivers = computed(() => getCapability('receivers'))
  return { receivers, available: computed(() => receivers.value !== undefined) }
}
