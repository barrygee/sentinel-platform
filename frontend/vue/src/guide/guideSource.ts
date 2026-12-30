import { GUIDES, type GuideTexts } from './guides'

/** Where the docs service serves the guides (`services/docs/backend`). */
export const GUIDES_URL = '/api/documentation/guides'

/**
 * The markdown of each guide to show, from the optional docs service.
 *
 * Throws when the service is absent or down, or answers with no guide the shell
 * knows or with one that is not a markdown string: the page then shows "guide
 * unavailable" rather than a tab with nothing in it.
 */
export async function loadGuides(): Promise<GuideTexts> {
  const response = await fetch(GUIDES_URL)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = (await response.json()) as { guides?: unknown }
  const guides = body.guides
  if (typeof guides !== 'object' || guides === null) throw new Error('no guides in the response')
  const received = guides as Record<string, unknown>
  const texts: GuideTexts = {}
  for (const { key } of GUIDES) {
    const markdown = received[key]
    if (markdown === undefined) continue
    if (typeof markdown !== 'string') throw new Error(`guide "${key}" is not text`)
    texts[key] = markdown
  }
  if (Object.keys(texts).length === 0) throw new Error('no known guide in the response')
  return texts
}
