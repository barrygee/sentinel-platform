import type { Page } from '@playwright/test'
import { installDocsServiceMocks } from './docsService'
import { installSdrManagerLocalMocks } from './sdrManagerLocal'

/** A healthy offline-map status: the source present, plenty of disk, and a
 *  tiny calibration table so estimates are easy to reason about. Exported for
 *  specs that need to assert against the same numbers. */
export const OFFLINE_MAP_STATUS = {
  basemap_available: true,
  basemap_max_zoom: 14,
  free_bytes: 50_000_000_000,
  used_bytes: 0,
  sources_configured: true,
  pmtiles_available: true,
  tiers_version: 'e2e-tiers-1',
  avg_tile_bytes: {
    basemap: { '0': 20_000, '6': 20_000, '12': 8_000, '14': 4_000 },
  },
}

/** What `GET /api/app/sections` lists for the platform alone: no section, then the
 *  radio hub's remote (the Radios card and the `receivers` capability) and the two
 *  SDR Manager services' (ADR 0007). The shell loads each as a federation remote
 *  from `/remotes/<id>/`. */
export const DEPLOYED_SECTIONS = [
  { id: 'radio', kind: 'radio', remoteEntry: '/remotes/radio/remoteEntry.js' },
  {
    id: 'sdr-manager-local',
    kind: 'sdr-manager-local',
    remoteEntry: '/remotes/sdr-manager-local/remoteEntry.js',
  },
  {
    id: 'sdr-manager-remote',
    kind: 'sdr-manager-remote',
    remoteEntry: '/remotes/sdr-manager-remote/remoteEntry.js',
  },
]

/** The sections `installUnavailableSections` lists, in nav order. */
const STAND_IN_SECTION_IDS = ['air', 'space', 'sea', 'comms', 'sdr']

/**
 * Lists five sections whose remotes cannot be loaded. The shell registers its
 * own stand-in for each (a nav link, a route and an "unavailable" page), which
 * is what lets this repo, holding no section, test section navigation in a
 * browser. Call after `installDefaultMocks`.
 */
export async function installUnavailableSections(page: Page): Promise<void> {
  await page.route(new RegExp(`/remotes/(${STAND_IN_SECTION_IDS.join('|')})/`), (route) =>
    route.abort(),
  )
  await page.route('/api/app/sections', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        sections: [
          ...STAND_IN_SECTION_IDS.map((id) => ({
            id,
            kind: 'section',
            remoteEntry: `/remotes/${id}/remoteEntry.js`,
          })),
          ...DEPLOYED_SECTIONS,
        ],
      }),
    })
  })
}

/**
 * Install default catch-all API stubs for every Sentinel `/api/**` route.
 *
 * The preview server serves the committed SPA bundle with no Python backend.
 * Any fetch to `/api/**` that the SPA makes during startup would otherwise
 * result in a 404 (Vite preview doesn't proxy to FastAPI). These stubs return
 * the minimal JSON shapes that stores and components expect so the app renders
 * without errors and tests can layer their own per-path overrides on top.
 *
 * Call this in `test.beforeEach` before `page.goto()`. Tests that need
 * specific data override individual routes with their own `page.route()` call
 * AFTER this one — Playwright matches routes in most-recently-registered order
 * so the override wins.
 *
 * WebSocket routes (/ws/sdr/**) must be stubbed separately per-test using
 * `page.routeWebSocket(...)`.
 */
/**
 * Answer the top-level settings fetch (/api/settings) that main.ts seeds the
 * app from: every section enabled, plus the given `app` settings.
 */
async function routeBootSettings(page: Page, appSettings: Record<string, unknown>): Promise<void> {
  await page.route('/api/settings', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        air: { enabled: true },
        space: { enabled: true },
        sea: { enabled: true },
        comms: { enabled: true },
        sdr: { enabled: true },
        app: appSettings,
      }),
    })
  })
}

export async function installDefaultMocks(page: Page): Promise<void> {
  // Map styles are served by FastAPI under /assets, so the preview 404s them and
  // MapLibre never fires `style.load` — and the map controls that hang off it
  // are never created. An empty style loads instantly and needs no tiles, sprites or
  // glyphs, which is all the accessible-surface assertions need. The glob
  // covers MINT (the default), `fiord*` (dark) and `osm-light*`, the light
  // one (OpenStreetMap's default colours).
  const emptyStyle = JSON.stringify({ version: 8, sources: {}, layers: [] })
  await page.route('**/assets/{fiord,osm-light,mint}*.json', (route) => {
    void route.fulfill({ contentType: 'application/json', body: emptyStyle })
  })

  // The sections the shell loads as federation remotes, before it mounts.
  // Stubbed rather than left to `vite preview` (which lists whatever is built)
  // so every spec sees the same ones, whatever happens to be in spa-dist/remotes/.
  await page.route('/api/app/sections', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ sections: DEPLOYED_SECTIONS }),
    })
  })

  // The docs component, deployed (as a full install runs it): the
  // /getting-started/ reads the repo's real guides.
  await installDocsServiceMocks(page)

  // This machine's sdr-manager-local, deployed, with one dongle plugged in.
  await installSdrManagerLocalMocks(page)

  // /api/air/messages is the notifications sync source (notifications store).
  await page.route('**/api/air/messages', (route) => {
    void route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) })
  })
  await page.route('**/api/air/messages/**', (route) => {
    if (route.request().method() !== 'GET') void route.fulfill({ status: 204 })
    else void route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) })
  })
  // Server-pushed alerts (SSE). An empty stream that asks the browser to wait
  // ten minutes before reconnecting, so EventSource stays quiet in tests.
  // Registered after the catch-all above: Playwright tries the newest route first.
  await page.route('**/api/air/messages/stream', (route) => {
    void route.fulfill({ contentType: 'text/event-stream', body: 'retry: 600000\n\n' })
  })
  await page.route('**/api/air/tracking', (route) => {
    void route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) })
  })
  await page.route('**/api/air/tracking/**', (route) => {
    if (route.request().method() !== 'GET') void route.fulfill({ status: 204 })
    else void route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) })
  })

  // SDR radios — no radios by default
  await page.route('/api/sdr/radios', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([]),
    })
  })

  // SDR reachability probe — the Settings dot and the radio dropdown poll this
  // per radio; default every radio to reachable so stubbed radios appear online.
  await page.route('/api/sdr/status/*', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ connected: true, reachable: true }),
    })
  })

  // Settings catch-all, registered FIRST so the per-namespace routes below
  // (added later) take priority — Playwright matches most-recently-registered
  // first. GET returns an empty object; PUT/DELETE are acknowledged silently.
  await page.route('/api/settings/**', (route) => {
    if (route.request().method() !== 'GET') {
      void route.fulfill({ status: 204 })
    } else {
      void route.fulfill({ contentType: 'application/json', body: JSON.stringify({}) })
    }
  })

  // Live config-file status, polled by useConfigFileSync. A constant
  // external_edit_at means "never edited on disk", so tests never reload.
  await page.route('/api/settings/config/file-status', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        path: '/app/backend/data/sentinel_config.json',
        syncing: true,
        external_edit_at: 0,
      }),
    })
  })
  // Top-level settings fetch (/api/settings) — used by main.ts to seed enabled
  // domains and other bootstrap data. Return all 5 domains enabled so the full
  // navigation renders whatever each section's own default is.
  await routeBootSettings(page, {})

  // Offline map downloads. App.vue fetches status + regions on every load and
  // the offline styles read tiles through the resolver endpoint, so
  // every spec needs these answered. No downloaded regions; empty tiles (204).
  // offline-maps.spec.ts overrides regions/create/delete with its own routes.
  await page.route('/api/offline-map/status', (route) => {
    void route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(OFFLINE_MAP_STATUS),
    })
  })
  await page.route('/api/offline-map/regions', (route) => {
    void route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) })
  })
  await page.route('**/api/offline-map/basemap/**', (route) => {
    void route.fulfill({ status: 204 })
  })
}
