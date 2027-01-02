import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLATFORM_ROOT, readAppLayout } from './appLayout.ts'

/** A throwaway app folder with the platform mounted in `sentinel/`, on the real file system. */
let appRoot: string
let platformRoot: string

function writeManifestText(text: string): void {
  writeFileSync(join(appRoot, 'sentinel-app.json'), text)
}

/** Writes a manifest with these values, and a title unless they set one. */
function writeManifest(values: Record<string, unknown>): void {
  writeManifestText(JSON.stringify({ title: 'Sentinel Example', ...values }))
}

/** Creates a web package in `folder` (relative to the app root) with the given `package.json`. */
function writePackage(folder: string, packageJson: unknown): void {
  mkdirSync(join(appRoot, folder), { recursive: true })
  writeFileSync(join(appRoot, folder, 'package.json'), JSON.stringify(packageJson))
}

function remoteIds(): string[] {
  return readAppLayout(platformRoot, {}).remotes.map((remote) => remote.id)
}

beforeEach(() => {
  appRoot = realpathSync(mkdtempSync(join(tmpdir(), 'sentinel-app-layout-')))
  platformRoot = join(appRoot, 'sentinel')
  mkdirSync(platformRoot)
})

afterEach(() => {
  rmSync(appRoot, { recursive: true, force: true })
})

describe('a platform that no app mounts', () => {
  it('is its own app root, on the standalone port, with only the platform remotes', () => {
    // Beside the platform, but with no manifest there it is not an app's section.
    writePackage('section/frontend', { name: '@sentinel/section-space' })

    const layout = readAppLayout(platformRoot, {})

    expect(layout.appRoot).toBe(platformRoot)
    expect(layout.title).toBe('Sentinel')
    expect(layout.webPort).toBe(8080)
    expect(layout.spaDistDirectory).toBe(join(platformRoot, 'frontend/spa-dist'))
    expect(layout.remotes.map((remote) => remote.id)).toEqual([
      'radio',
      'sdr-manager-local',
      'sdr-manager-remote',
    ])
  })

  it('defaults to this checkout and the real environment', () => {
    vi.stubEnv('SPA_DIST_DIRECTORY', join(appRoot, 'elsewhere'))

    const layout = readAppLayout()

    expect(PLATFORM_ROOT).toBe(resolve(import.meta.dirname, '../../..'))
    expect(layout.platformRoot).toBe(PLATFORM_ROOT)
    expect(layout.spaDistDirectory).toBe(join(appRoot, 'elsewhere'))
    vi.unstubAllEnvs()
  })
})

describe('an app that mounts the platform', () => {
  it('has its own name, folder and port', () => {
    writeManifest({ title: ' Sentinel Space ', portBase: 8120, components: [] })

    const layout = readAppLayout(platformRoot, {})

    expect(layout.platformRoot).toBe(platformRoot)
    expect(layout.appRoot).toBe(dirname(platformRoot))
    expect(layout.title).toBe('Sentinel Space')
    expect(layout.webPort).toBe(8120)
    expect(layout.spaDistDirectory).toBe(join(appRoot, 'spa-dist'))
  })

  it.each([
    ['set', '/elsewhere/build', '/elsewhere/build'],
    ['padded with spaces', '  /elsewhere/build ', '/elsewhere/build'],
  ])('builds where SPA_DIST_DIRECTORY says when it is %s', (_case, value, expected) => {
    writeManifest({ portBase: 8120, components: [] })

    const layout = readAppLayout(platformRoot, { SPA_DIST_DIRECTORY: value })

    expect(layout.spaDistDirectory).toBe(resolve(expected))
  })

  it.each(['', '   '])('ignores a blank SPA_DIST_DIRECTORY (%j)', (value) => {
    writeManifest({ portBase: 8120, components: [] })

    const layout = readAppLayout(platformRoot, { SPA_DIST_DIRECTORY: value })

    expect(layout.spaDistDirectory).toBe(join(appRoot, 'spa-dist'))
  })
})

describe('the remotes', () => {
  it("describes a section app's one section by its package name", () => {
    writeManifest({ portBase: 8120, components: ['space', 'docs'] })
    writePackage('section/frontend', { name: '@sentinel/section-space' })

    expect(readAppLayout(platformRoot, {}).remotes).toEqual([
      {
        id: 'space',
        kind: 'section',
        packageDirectory: join(appRoot, 'section/frontend'),
        registerModule: '@sentinel/section-space/section',
        registerFile: 'src/section.ts',
      },
    ])
  })

  it("finds the main app's mounted sections, skipping folders without a web package", () => {
    writeManifest({ portBase: 8160 })
    writePackage('sections/sea/section/frontend', { name: '@sentinel/section-sea' })
    writePackage('sections/air/section/frontend', { name: '@sentinel/section-air' })
    mkdirSync(join(appRoot, 'sections/not-fetched'))

    expect(remoteIds()).toEqual(['air', 'sea', 'radio', 'sdr-manager-local', 'sdr-manager-remote'])
  })

  it('leaves out a section the manifest does not list', () => {
    writeManifest({ portBase: 8160, components: ['air'] })
    writePackage('sections/sea/section/frontend', { name: '@sentinel/section-sea' })
    writePackage('sections/air/section/frontend', { name: '@sentinel/section-air' })

    expect(remoteIds()).toEqual(['air'])
  })

  it('reads component ids trimmed and in any case, as the backend does', () => {
    writeManifest({ portBase: 8120, components: [' Space '] })
    writePackage('section/frontend', { name: '@sentinel/section-space' })

    expect(remoteIds()).toEqual(['space'])
  })

  it.each([
    [['core', 'docs'], []],
    [['radio'], ['radio', 'sdr-manager-local']],
    [['sdr-manager-remote'], ['sdr-manager-remote']],
    [
      ['radio', 'sdr-manager-remote'],
      ['radio', 'sdr-manager-local', 'sdr-manager-remote'],
    ],
  ])('for components %j, has the platform remotes %j', (components, expected) => {
    writeManifest({ portBase: 8110, components })

    expect(remoteIds()).toEqual(expected)
  })

  it('takes the platform remotes’ packages from the platform', () => {
    writeManifest({ portBase: 8110, components: ['radio', 'sdr-manager-remote'] })

    expect(readAppLayout(platformRoot, {}).remotes).toEqual(
      ['radio', 'sdr-manager-local', 'sdr-manager-remote'].map((id) => ({
        id,
        kind: id,
        packageDirectory: join(platformRoot, 'services', id, 'frontend'),
        registerModule: `@sentinel/${id}/register`,
        registerFile: 'src/register.ts',
      })),
    )
  })

  it('refuses a listed section that has no web package, naming every one missing', () => {
    writeManifest({ portBase: 8160, components: ['air', 'sdr', 'typo', 'radio'] })
    writePackage('sections/air/section/frontend', { name: '@sentinel/section-air' })

    expect(() => readAppLayout(platformRoot, {})).toThrow(/no web package found for sdr, typo;/)
  })

  it("refuses a section app whose one section isn't there", () => {
    writeManifest({ portBase: 8120, components: ['space'] })

    expect(() => readAppLayout(platformRoot, {})).toThrow(/no web package found for space;/)
  })

  it.each([[{ name: 'space' }], [{ name: 7 }], [{}]])(
    'refuses a section package that is not named after its section: %j',
    (packageJson) => {
      writeManifest({ portBase: 8120 })
      writePackage('section/frontend', packageJson)

      expect(() => readAppLayout(platformRoot, {})).toThrow(
        /section\/frontend\/package\.json: "name" must be "@sentinel\/section-<id>"/,
      )
    },
  )
})

describe('a wrong manifest', () => {
  it.each([
    ['not JSON', 'nope', /sentinel-app\.json: .*JSON/],
    ['a list', '[]', /it must hold one JSON object/],
    ['null', 'null', /it must hold one JSON object/],
    ['a bare number', '7', /it must hold one JSON object/],
  ])('is refused when it is %s', (_case, text, message) => {
    writeManifestText(text)

    expect(() => readAppLayout(platformRoot, {})).toThrow(message)
  })

  it.each([
    ['no title', { title: undefined, portBase: 8120 }, /"title" must be the app's name/],
    ['a blank title', { title: '  ', portBase: 8120 }, /"title" must be the app's name/],
    ['a title that is no text', { title: 7, portBase: 8120 }, /"title" must be the app's name/],
    ['no port', {}, /"portBase" must be a whole number/],
    ['a port in quotes', { portBase: '8120' }, /"portBase" must be a whole number/],
    ['a fractional port', { portBase: 8120.5 }, /"portBase" must be a whole number/],
    ['components in one string', { portBase: 8120, components: 'air' }, /"components" must be/],
    ['a component that is no id', { portBase: 8120, components: [7] }, /"components" must be/],
  ])('is refused when it has %s', (_case, values, message) => {
    writeManifest(values)

    expect(() => readAppLayout(platformRoot, {})).toThrow(message)
  })
})
