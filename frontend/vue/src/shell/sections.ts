import { webRemotes } from 'virtual:sentinel-web-remotes'
import type { SectionSource } from './sectionLoader'

/**
 * Every section of the app, imported from its workspace package — how the shell finds
 * its sections in the Vite dev server and in tests (`shell/sections`). The list
 * is generated from the app's `sentinel-app.json` (`webRemotesPlugin`); a
 * platform that no app mounts has the SDR Manager remotes only.
 *
 * The production build swaps this module for `sections.federated.ts` (see
 * vite.config.ts), which loads each section as a Module Federation remote
 * instead, so sections ship and deploy separately from the shell. Both expose
 * the same `sectionSources()`, and `loadSections` treats them identically.
 *
 * The map sections always load: the app is made of them. The SDR Manager
 * remotes load only when the backend lists them (`GET /api/app/sections`), as
 * in the built app: sdr-manager-local runs only where it is installed,
 * and loading it without its service leaves its cards retrying a stream that
 * isn't there. With no list to go by (no backend), and in specs, both load.
 */
export async function sectionSources(): Promise<SectionSource[]> {
  // Specs have no backend to ask: they load every remote.
  if (import.meta.env.MODE === 'test') return webRemotes
  const deployedIds = await deployedRemoteIds()
  return webRemotes.filter(
    (source) => source.kind === 'section' || deployedIds === null || deployedIds.has(source.id),
  )
}

/** The ids the backend lists as deployed, or null when the list can't be read. */
async function deployedRemoteIds(): Promise<Set<string> | null> {
  try {
    const response = await fetch('/api/app/sections')
    if (!response.ok) return null
    const listed = ((await response.json()) as { sections?: unknown }).sections
    if (!Array.isArray(listed)) return null
    const ids = listed.map((entry) => (entry as { id?: unknown } | null)?.id)
    return new Set(ids.filter((id): id is string => typeof id === 'string'))
  } catch {
    return null
  }
}
