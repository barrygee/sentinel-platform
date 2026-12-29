import { defineConfig } from 'vite'
import { resolve } from 'path'
import {
  lazyMapSharesPlugin,
  sharedPackageModulesPlugin,
  shellFederationPlugin,
} from '@sentinel/web-config/federation'
import { readAppLayout } from '@sentinel/web-config/app-layout'
import {
  appTitlePlugin,
  sectionsPreviewPlugin,
  sentinelVuePlugin,
  webRemotesPlugin,
} from '@sentinel/web-config/vite'

/**
 * The shell's Vite config.
 *
 * `vite build` produces the federated app: the shell is a Module Federation
 * host and loads each section as a remote (built separately into the web
 * build's remotes/<id>/ by `npm run build`), by swapping `shell/sections`
 * for `shell/sections.federated`. The dev server and tests import the section
 * packages directly instead, so HMR and vitest see one ordinary module graph.
 * SENTINEL_SECTIONS=static forces the direct imports into a build too.
 *
 * The app's name, which sections, where the build goes and which backend the dev server
 * forwards to all follow from the app's `sentinel-app.json` (`readAppLayout`).
 */
export default defineConfig(({ command }) => {
  const federated = command === 'build' && process.env.SENTINEL_SECTIONS !== 'static'
  const appLayout = readAppLayout()
  const backendOrigin = `http://localhost:${appLayout.webPort}`
  return {
    plugins: [
      sentinelVuePlugin(),
      // map-kit and MapLibre load only when imported, so SDR Manager-only
      // mode never downloads the map (federation.ts).
      ...(federated ? [shellFederationPlugin(), lazyMapSharesPlugin()] : []),
      // The shell provides every shared-package module to the sections (main.ts).
      sharedPackageModulesPlugin({ federated }),
      // The sections `shell/sections` imports directly.
      webRemotesPlugin(appLayout.remotes),
      appTitlePlugin(appLayout.title),
      // `vite preview` (the e2e server) also answers GET /api/app/sections.
      sectionsPreviewPlugin(appLayout.spaDistDirectory),
    ],
    resolve: {
      alias: [
        ...(federated
          ? [
              {
                find: /^(\.|@)\/shell\/sections$/,
                replacement: resolve(__dirname, 'src/shell/sections.federated.ts'),
              },
            ]
          : []),
        { find: '@', replacement: resolve(__dirname, 'src') },
      ],
    },
    server: {
      port: 5173,
      // An app's sections and node_modules are outside this repo, which is all
      // Vite would serve files from by default.
      fs: { allow: [appLayout.appRoot, appLayout.platformRoot] },
      proxy: {
        '/api': {
          target: backendOrigin,
          changeOrigin: true,
        },
        '/ws': {
          target: `ws://localhost:${appLayout.webPort}`,
          ws: true,
        },
        '/assets': {
          target: backendOrigin,
          changeOrigin: true,
        },
        '/frontend': {
          target: backendOrigin,
          changeOrigin: true,
        },
      },
    },
    // `vite preview` serves the Playwright e2e suite, and by default it inherits
    // `server.proxy` above — so any /api or /ws call a spec doesn't mock went on
    // to whatever answers on the app's port, which on a dev machine is the live stack
    // (a stray DELETE would remove real data). An explicit empty proxy keeps
    // the suite self-contained: an unmocked call now fails, as it does in CI.
    preview: {
      proxy: {},
    },
    build: {
      outDir: appLayout.spaDistDirectory,
      emptyOutDir: true,
      // Output JS/CSS bundles under /spa-assets/ to avoid clashing with the
      // /assets/ static mount (map tiles, PMTiles, sprites) served by FastAPI.
      assetsDir: 'spa-assets',
    },
  }
})
