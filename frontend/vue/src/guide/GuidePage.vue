<template>
  <GuideSurface :pinned="pinned" data-testid="guide-page" @keydown.esc="closeGuide">
    <GuideHeader @close="closeGuide">
      <GuideTabs
        v-if="hasTabs"
        :guides="shownGuides"
        :selected="selectedGuide"
        :panel-id="PANEL_ID"
        @select="selectGuide"
      />
    </GuideHeader>
    <div
      :id="PANEL_ID"
      :role="hasTabs ? 'tabpanel' : undefined"
      :aria-labelledby="hasTabs ? guideTabId(selectedGuide) : undefined"
    >
      <GuideArticle ref="articleRef" :key="selectedGuide" :markdown="guides[selectedGuide] ?? ''" />
    </div>
  </GuideSurface>
</template>

<script setup lang="ts">
/**
 * `GuidePage` — the getting-started page (`/getting-started/<guide>`): a top row
 * with a tab per guide and ×, then the chosen guide's steps. A single guide (an
 * app's own) needs no tabs.
 *
 * Opening the page moves focus to the guide's title, so a screen reader starts
 * reading at the top; switching tabs leaves focus on the tab. Escape closes the
 * page, as it closes Settings.
 *
 * Mounted by `GuideRouteView` once the guides have loaded.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { pageTitle } from '@/shell/appTitle'
import GuideArticle from './GuideArticle.vue'
import GuideHeader from './GuideHeader.vue'
import GuideSurface from './GuideSurface.vue'
import GuideTabs from './GuideTabs.vue'
import { guidesIn, guideTabId, type GuideTexts } from './guides'
import { useGuideReturn } from './useGuideReturn'
import { useGuideSelection } from './useGuideSelection'

const PANEL_ID = 'guide-panel'

const props = defineProps<{
  /** The markdown of each guide to show. */
  guides: GuideTexts
  /** No footer below the page (SDR Manager-only mode). */
  pinned?: boolean
}>()

const shownGuides = computed(() => guidesIn(props.guides))
const hasTabs = computed(() => shownGuides.value.length > 1)

const { closeGuide } = useGuideReturn()
const { selectedGuide, selectGuide } = useGuideSelection(() => shownGuides.value)
const articleRef = ref<InstanceType<typeof GuideArticle> | null>(null)

// One page, so the window title names the guide showing (WCAG 2.4.2).
watch(
  selectedGuide,
  (guide) => {
    const label = shownGuides.value.find((candidate) => candidate.key === guide)?.tabLabel ?? ''
    document.title = pageTitle(
      hasTabs.value ? `GETTING STARTED: ${label.toUpperCase()}` : 'GETTING STARTED',
    )
  },
  { immediate: true },
)

onMounted(() => articleRef.value?.focusTitle())
</script>
