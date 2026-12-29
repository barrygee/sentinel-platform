import { readFileSync } from 'node:fs'
import { afterEach, describe, it, expect, vi } from 'vitest'
import type { UserConfig } from 'vite'
import { readAppLayout } from '@sentinel/web-config/app-layout'
import viteConfig from './vite.config'

vi.mock('@sentinel/web-config/app-layout', { spy: true })

/**
 * The shell's Vite config decides where `/api` and `/ws` go in each server.
 *
 * `vite preview` serves the Playwright e2e suite. Vite gives it the dev
 * server's proxy unless the config sets its own (`preview.proxy ?? server.proxy`),
 * and the dev proxy points at :8080 — the live stack on a dev machine — so an
 * unmocked call from a spec, a DELETE included, would reach real data.
 */
function resolveConfig(command: 'serve' | 'build'): UserConfig {
  return viteConfig({ command, mode: 'test', isSsrBuild: false, isPreview: false }) as UserConfig
}

describe('vite.config', () => {
  it.each(['serve', 'build'] as const)(
    'gives the preview (e2e) server its own empty proxy when run for %s',
    (command) => {
      const config = resolveConfig(command)

      // Present, so Vite does not fall back to the dev proxy, and empty.
      expect(config.preview?.proxy).toBeDefined()
      expect(config.preview?.proxy).toEqual({})
    },
  )

  it('keeps the dev server forwarding the API and sockets to the backend on :8080', () => {
    const proxy = resolveConfig('serve').server?.proxy as Record<string, { target: string }>

    expect(proxy['/api']?.target).toBe('http://localhost:8080')
    expect(proxy['/ws']?.target).toBe('ws://localhost:8080')
  })

  describe('for an app that mounts the platform', () => {
    afterEach(() => {
      vi.mocked(readAppLayout).mockReset()
    })

    function resolveMountedConfig(): UserConfig {
      vi.mocked(readAppLayout).mockReturnValue({
        title: 'Sentinel Space',
        platformRoot: '/app/sentinel',
        appRoot: '/app',
        spaDistDirectory: '/app/spa-dist',
        webPort: 8120,
        remotes: [],
      })
      return resolveConfig('serve')
    }

    it("forwards every proxied path to the app's own port", () => {
      const proxy = resolveMountedConfig().server?.proxy as Record<string, { target: string }>

      expect(
        Object.fromEntries(Object.entries(proxy).map(([path, { target }]) => [path, target])),
      ).toEqual({
        '/api': 'http://localhost:8120',
        '/ws': 'ws://localhost:8120',
        '/assets': 'http://localhost:8120',
        '/frontend': 'http://localhost:8120',
      })
    })

    it("serves the app's files, whose sections are outside the platform, and nothing above", () => {
      expect(resolveMountedConfig().server?.fs?.allow).toEqual(['/app', '/app/sentinel'])
    })

    it("puts the app's name in the page", () => {
      const plugins = resolveMountedConfig().plugins as Array<{
        name?: string
        transformIndexHtml?: { handler: (html: string) => string }
      }>
      const titlePlugin = plugins.find((plugin) => plugin?.name === 'sentinel-app-title')

      expect(
        titlePlugin?.transformIndexHtml?.handler(readFileSync('index.html', 'utf8')),
      ).toContain('<title>SENTINEL SPACE</title>')
    })

    it("builds into the app's folder", () => {
      expect(resolveMountedConfig().build?.outDir).toBe('/app/spa-dist')
    })
  })
})
