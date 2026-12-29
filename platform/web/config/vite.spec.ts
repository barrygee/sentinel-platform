import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Plugin, UserConfig } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebRemote } from './appLayout.ts'
import {
  APP_TITLE_ID,
  appTitlePlugin,
  builtSections,
  sentinelSectionViteConfig,
  WEB_REMOTES_ID,
  webRemotesPlugin,
} from './vite.ts'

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

describe('appTitlePlugin', () => {
  function transformHtml(title: string, html: string): string {
    const { handler, order } = appTitlePlugin(title).transformIndexHtml as unknown as {
      handler: (html: string) => string
      order: string
    }
    // Any later and Vite warns about both names as undefined environment variables.
    expect(order).toBe('pre')
    return handler(html)
  }

  it.each(['Sentinel Space', 'Say "hello"\nworld'])('exports the title %j', async (title) => {
    const plugin = appTitlePlugin(title)
    const code = callHook(plugin, 'load', callHook(plugin, 'resolveId', APP_TITLE_ID)) as string
    const generated = await import(/* @vite-ignore */ `data:text/javascript,${encodeURI(code)}`)

    expect(generated.appTitle).toBe(title)
  })

  it('leaves every other module alone', () => {
    const plugin = appTitlePlugin('Sentinel')

    expect(callHook(plugin, 'resolveId', './appTitle')).toBeUndefined()
    expect(callHook(plugin, 'load', '/app/src/main.ts')).toBeUndefined()
  })

  it('names the page in capitals and the installed app as written', () => {
    expect(
      transformHtml(
        'Sentinel Space',
        '<title>%SENTINEL_PAGE_TITLE%</title><meta content="%SENTINEL_APP_TITLE%" />',
      ),
    ).toBe('<title>SENTINEL SPACE</title><meta content="Sentinel Space" />')
  })

  it('escapes a title that would otherwise be read as HTML', () => {
    expect(transformHtml('A<b> & "c" $&', '<meta content="%SENTINEL_APP_TITLE%" />')).toBe(
      '<meta content="A&lt;b&gt; &amp; &quot;c&quot; $&amp;" />',
    )
  })
})

describe('builtSections', () => {
  let distDirectory: string
  afterEach(() => {
    rmSync(distDirectory, { recursive: true, force: true })
  })

  function build(remoteIds: string[]): void {
    distDirectory = mkdtempSync(join(tmpdir(), 'sentinel-dist-'))
    for (const id of remoteIds) {
      mkdirSync(join(distDirectory, 'remotes', id), { recursive: true })
      writeFileSync(join(distDirectory, 'remotes', id, 'remoteEntry.js'), '')
    }
  }

  it('lists what is built with the kinds the backend gives them, sections first', () => {
    build(['sdr-manager-remote', 'sdr-manager-local', 'radio', 'sea', 'air'])
    mkdirSync(join(distDirectory, 'remotes', 'not-built'))

    expect(builtSections(distDirectory).map(({ id, kind }) => [id, kind])).toEqual([
      ['air', 'section'],
      ['sea', 'section'],
      ['radio', 'radio'],
      ['sdr-manager-local', 'sdr-manager-local'],
      ['sdr-manager-remote', 'sdr-manager-remote'],
    ])
    expect(builtSections(distDirectory)[2]!.remoteEntry).toBe('/remotes/radio/remoteEntry.js')
  })

  it('lists none before anything is built', () => {
    build([])

    expect(builtSections(distDirectory)).toEqual([])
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
