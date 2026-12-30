import { computed, type ComputedRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { GUIDE_BASE_PATH, guideParamOf } from '@/router/docsRoute'
import { getAppMode } from '@/shell/appMode'
import type { Guide, GuideKey } from './guides'

/**
 * Which guide's tab is showing, kept in the URL (`/getting-started/<guide>`) so a link or
 * a reload opens the same tab.
 *
 * Plain `/getting-started/`, or a guide this app doesn't show, opens the guide
 * for the mode this deployment runs in (SDR Manager only on an SDR Manager-only
 * machine, otherwise the full Sentinel one), or the first one when the app
 * doesn't show that either: an app's own guide is the only one it shows.
 *
 * @param guides The guides this app shows, in tab order; at least one.
 */
export function useGuideSelection(guides: () => Guide[]): {
  selectedGuide: ComputedRef<GuideKey>
  selectGuide: (guide: GuideKey) => void
} {
  const route = useRoute()
  const router = useRouter()

  const modeGuide: GuideKey =
    getAppMode().mode === 'sdr-manager-local-only' ? 'sdr-manager-only' : 'full-sentinel'

  const selectedGuide = computed<GuideKey>(() => {
    const shownKeys = guides().map((guide) => guide.key)
    const requested = guideParamOf(route)
    return (
      shownKeys.find((key) => key === requested) ??
      shownKeys.find((key) => key === modeGuide) ??
      shownKeys[0]!
    )
  })

  /** Show another guide. Replaces the entry, so switching tabs doesn't fill Back. */
  function selectGuide(guide: GuideKey): void {
    if (guide !== selectedGuide.value) void router.replace(`${GUIDE_BASE_PATH}/${guide}`)
  }

  return { selectedGuide, selectGuide }
}
