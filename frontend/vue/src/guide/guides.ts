/**
 * The getting-started guides the shell knows, for the `/getting-started/<guide>`
 * page. The docs service sends the markdown of those to show: the app's own
 * guide (`docs/getting-started.md` in the app) by itself, or else the platform's
 * (`docs/getting-started/<key>.md`), one per way of running Sentinel. This is
 * only what the shell needs to name and order the tabs.
 */

/** The guides, in tab order. */
export const GUIDES = [
  { key: 'app', tabLabel: 'This app' },
  { key: 'full-sentinel', tabLabel: 'Sentinel' },
  { key: 'sdr-manager-only', tabLabel: 'SDR Manager only' },
] as const

/** One guide's key and tab label. */
export type Guide = (typeof GUIDES)[number]

/** A guide's key: its tab and its URL segment. */
export type GuideKey = Guide['key']

/** The markdown of each guide to show, keyed by guide. Never empty (`loadGuides`). */
export type GuideTexts = Partial<Record<GuideKey, string>>

/** The guides `texts` holds, in tab order. */
export function guidesIn(texts: GuideTexts): Guide[] {
  return GUIDES.filter((guide) => texts[guide.key] !== undefined)
}

/** The id of a guide's tab, which the tab panel showing that guide is labelled by. */
export function guideTabId(guide: GuideKey): string {
  return `guide-tab-${guide}`
}
