import type { Plugin, UserConfig } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebRemote } from './appLayout.ts'
import { sentinelSectionViteConfig, WEB_REMOTES_ID, webRemotesPlugin } from './vite.ts'

function sectionRemote(id: string): WebRemote {
  return {
    id,
    kind: 'section',
    packageDirectory: `/app/sections/${id}/section/frontend`,
    registerModule: `@sentinel/section-${id}/section`,
    registerFile: 'src/section.ts',
  }
}

const SDR_MANAGER_REMOTE: WebRemote = {
  id: 'sdr-manager-remote',
  kind: 'sdr-manager-remote',
  packageDirectory: '/app/sentinel/services/sdr-manager-remote/frontend',
  registerModule: '@sentinel/sdr-manager-remote/register',
  registerFile: 'src/register.ts',
}

type PluginHook = (...args: unknown[]) => unknown

/** Calls one of the plugin's hooks, all written as plain functions. */
function callHook(plugin: Plugin, name: 'config' | 'resolveId' | 'load', argument: unknown) {
  return (plugin[name] as unknown as PluginHook)(argument)
}

/** The code the plugin generates for the module the shell imports. */
function generatedModule(remotes: WebRemote[]): string {
  const plugin = webRemotesPlugin(remotes)
  return callHook(plugin, 'load', callHook(plugin, 'resolveId', WEB_REMOTES_ID)) as string
}

describe('webRemotesPlugin', () => {
  it('lists the sections in registration order, then the SDR Manager remotes', () => {
    const code = generatedModule([
      SDR_MANAGER_REMOTE,
      sectionRemote('sea'),
      sectionRemote('air'),
      sectionRemote('space'),
    ])

    expect(code.split('\n').filter((line) => line.startsWith('  {'))).toEqual([
      '  { id: "air", kind: "section", load: () => import("@sentinel/section-air/section") },',
      '  { id: "space", kind: "section", load: () => import("@sentinel/section-space/section") },',
      '  { id: "sea", kind: "section", load: () => import("@sentinel/section-sea/section") },',
      '  { id: "sdr-manager-remote", kind: "sdr-manager-remote", ' +
        'load: () => import("@sentinel/sdr-manager-remote/register") },',
    ])
  })

  it('generates an empty list for an app with no remotes', async () => {
    const code = generatedModule([])
    const generated = await import(/* @vite-ignore */ `data:text/javascript,${encodeURI(code)}`)

    expect(generated.webRemotes).toEqual([])
  })

  it('leaves every other module alone', () => {
    const plugin = webRemotesPlugin([sectionRemote('air')])

    expect(callHook(plugin, 'resolveId', './sections')).toBeUndefined()
    expect(callHook(plugin, 'load', '/app/src/main.ts')).toBeUndefined()
  })

  it("has Vite scan each package's entry for dependencies, relative to its root", () => {
    const config = callHook(
      webRemotesPlugin([sectionRemote('air'), SDR_MANAGER_REMOTE]),
      'config',
      {
        root: '/app/sentinel/frontend/vue',
      },
    ) as UserConfig

    expect(config.optimizeDeps?.entries).toEqual([
      'index.html',
      '../../../sections/air/section/frontend/src/section.ts',
      '../../services/sdr-manager-remote/frontend/src/register.ts',
    ])
  })

  it('scans from the working directory when the config names no root', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/app')

    const config = callHook(webRemotesPlugin([sectionRemote('air')]), 'config', {}) as UserConfig

    expect(config.optimizeDeps?.entries).toEqual([
      'index.html',
      'sections/air/section/frontend/src/section.ts',
    ])
  })
})

describe('sentinelSectionViteConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("publishes the remote inside the app's web build", () => {
    vi.stubEnv('SPA_DIST_DIRECTORY', '/app/spa-dist')

    const config = sentinelSectionViteConfig('space')

    expect(config.base).toBe('/remotes/space/')
    expect(config.build?.outDir).toBe('/app/spa-dist/remotes/space')
  })
})
