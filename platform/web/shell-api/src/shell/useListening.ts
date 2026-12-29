import { computed } from 'vue'
import { getCapability } from '@sentinel/shell-api/shell/capabilities'

/**
 * The `listening` capability for a component, with a reactive `connected` and
 * an `available` flag. While `available` is false the app has no SDR section:
 * hide the controls that tune or save frequencies. While only `connected` is
 * false, say to connect an SDR.
 */
export function useListening() {
  const listening = computed(() => getCapability('listening'))
  return {
    listening,
    available: computed(() => listening.value !== undefined),
    connected: computed(() => listening.value?.connected ?? false),
  }
}
