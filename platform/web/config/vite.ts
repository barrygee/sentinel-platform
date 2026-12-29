/**
 * Vite settings shared by the SPA (the shell), the section remote builds and
 * the web packages' tests.
 */
import vue from '@vitejs/plugin-vue'
import { existsSync, readdirSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { defineConfig, type Plugin, type PluginOption, type UserConfig } from 'vite'
import { readAppLayout, type PlatformRemoteId, type WebRemote } from './appLayout.ts'
import {
  inRegistrationOrder,
  REMOTE_ENTRY_FILENAME,
  sectionFederationPlugin,
  sectionRemoteBase,
} from './federation.ts'

/**
 * The Vue plugin as every Sentinel bundle compiles templates: absolute asset
 * URLs (`/assets/…`, `/frontend/…`) are left alone, because the backend serves
 * them at runtime — they are not modules to bundle.
 */
export function sentinelVuePlugin(): PluginOption {
  return vue({
    template: {
      transformAssetUrls: { img: [], link: [], video: [], source: [] },
    },
  })
}

/**
 * The production build of one section as a Module Federation remote, published
 * to `remotes/<id>/` in the app's web build and served from `/remotes/<id>/`.
 *
 * @param sectionId e.g. `air`.
 * @param options.registerEntry the module exposed as `./register`, when it is
 *   not `./src/section.ts` (the SDR Manager packages, which are not sections).
 * @param options.usesMap false for a remote that draws no map, so it never
 *   makes the shell load MapLibre (`sectionFederationPlugin`). Default true.
 */
export function sentinelSectionViteConfig(
  sectionId: string,
  options: { registerEntry?: string; usesMap?: boolean } = {},
): UserConfig {
  return defineConfig({
    base: sectionRemoteBase(sectionId),
    plugins: [
      sentinelVuePlugin(),
      sectionFederationPlugin(sectionId, options.registerEntry, { usesMap: options.usesMap }),
    ],
    build: {
      outDir: resolve(readAppLayout().spaDistDirectory, 'remotes', sectionId),
      emptyOutDir: true,
      // Like the shell's: `assets/` is the backend's tile/sprite/font mount, so
      // a remote's chunks under remotes/<id>/assets/ would be caught by
      // anything matching `/assets/` (proxy rules, e2e routes that stub tiles).
      assetsDir: 'spa-assets',
      // A federation remote is loaded by the shell, which needs only its entry.
      rolldownOptions: { input: {} },
    },
  })
}

/** The id the shell imports to get the app's remotes, each with its `load()`. */
export const WEB_REMOTES_ID = 'virtual:sentinel-web-remotes'

/**
 * Resolves {@link WEB_REMOTES_ID} to a module listing `remotes`, sections first
 * and in registration order, each importing its package directly. The dev server,
 * tests and `SENTINEL_SECTIONS=static` builds load the sections through it.
 *
 * The packages must be workspaces of the app, so that their names resolve.
 */
export function webRemotesPlugin(remotes: WebRemote[]): Plugin {
  const resolvedId = `\0${WEB_REMOTES_ID}`
  const sectionIds = remotes.filter(({ kind }) => kind === 'section').map(({ id }) => id)
  const orderedRemotes = [
    ...inRegistrationOrder(sectionIds).map((id) => remotes.find((remote) => remote.id === id)!),
    ...remotes.filter(({ kind }) => kind !== 'section'),
  ]
  return {
    name: 'sentinel-web-remotes',
    config: (config) => ({
      // Vite looks for dependencies to pre-bundle from index.html and can't
      // follow a generated module, so it is given the packages' entries too.
      // Otherwise it finds them one by one, reloading the page each time.
      optimizeDeps: {
        entries: [
          'index.html',
          ...remotes.map((remote) =>
            relative(
              resolve(config.root ?? process.cwd()),
              resolve(remote.packageDirectory, remote.registerFile),
            ),
          ),
        ],
      },
    }),
    resolveId: (id) => (id === WEB_REMOTES_ID ? resolvedId : undefined),
    load(id) {
      if (id !== resolvedId) return undefined
      const entries = orderedRemotes.map(
        (remote) =>
          `  { id: ${JSON.stringify(remote.id)}, kind: ${JSON.stringify(remote.kind)}, ` +
          `load: () => import(${JSON.stringify(remote.registerModule)}) },`,
      )
      return `export const webRemotes = [\n${entries.join('\n')}\n]\n`
    },
  }
}

/** The id the shell imports to get the app's name. */
export const APP_TITLE_ID = 'virtual:sentinel-app-title'

/** Escapes text for use in HTML, inside an element or a quoted attribute. */
function escapeHtml(text: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
  return text.replace(/[&<>"]/g, (character) => entities[character]!)
}

/**
 * Gives the shell the app's name: as `appTitle` from {@link APP_TITLE_ID}, and
 * in index.html, in place of `%SENTINEL_PAGE_TITLE%` (capitals, as every page
 * title is) and `%SENTINEL_APP_TITLE%`.
 */
export function appTitlePlugin(title: string): Plugin {
  const resolvedId = `\0${APP_TITLE_ID}`
  return {
    name: 'sentinel-app-title',
    resolveId: (id) => (id === APP_TITLE_ID ? resolvedId : undefined),
    load: (id) =>
      id === resolvedId ? `export const appTitle = ${JSON.stringify(title)}\n` : undefined,
    transformIndexHtml: {
      // Before Vite looks for its own `%NAME%` environment variables.
      order: 'pre',
      handler: (html) =>
        html
          .replaceAll('%SENTINEL_PAGE_TITLE%', () => escapeHtml(title.toUpperCase()))
          .replaceAll('%SENTINEL_APP_TITLE%', () => escapeHtml(title)),
    },
  }
}

/** The platform services' remotes: settings and capabilities only, never a map section. */
const PLATFORM_REMOTE_IDS: ReadonlySet<string> = new Set<PlatformRemoteId>([
  'radio',
  'sdr-manager-local',
  'sdr-manager-remote',
])

/**
 * The section remotes built into `distDir/remotes/`, as `GET /api/app/sections`
 * lists them: those with a remote entry, in registration order.
 */
export function builtSections(
  distDir: string,
): Array<{ id: string; kind: string; remoteEntry: string }> {
  const remotesDir = resolve(distDir, 'remotes')
  if (!existsSync(remotesDir)) return []
  const ids = readdirSync(remotesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((sectionId) => existsSync(resolve(remotesDir, sectionId, REMOTE_ENTRY_FILENAME)))
  return inRegistrationOrder(ids).map((sectionId) => ({
    id: sectionId,
    // Like the backend's manifests: each platform service's id is its kind.
    kind: PLATFORM_REMOTE_IDS.has(sectionId) ? sectionId : 'section',
    remoteEntry: `${sectionRemoteBase(sectionId)}${REMOTE_ENTRY_FILENAME}`,
  }))
}

/**
 * `vite preview` as a composed static server: besides the built shell and its
 * remotes (static files under remotes/<id>/), it answers `GET /api/app/sections`
 * from what is built — the one backend endpoint the shell needs before it can
 * show anything. The Playwright suite runs against this.
 */
export function sectionsPreviewPlugin(distDir: string): Plugin {
  return {
    name: 'sentinel-sections-preview',
    configurePreviewServer(server) {
      server.middlewares.use('/api/app/sections', (request, response, next) => {
        if (request.method !== 'GET') return next()
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ sections: builtSections(distDir) }))
      })
    },
  }
}

export { REMOTE_ENTRY_FILENAME }
