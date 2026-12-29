import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { SectionSource } from './sectionLoader'

/**
 * `sections.ts` narrows the list generated from the app's manifest
 * (`webRemotesPlugin`) to the parts the backend runs. The list is a stand-in
 * here, except in the last test, as this repo holds no section.
 */
const MAP_SECTIONS = ['air', 'space']
const EVERY_REMOTE = [...MAP_SECTIONS, 'sdr-manager-local', 'sdr-manager-remote']

const generatedRemotes: SectionSource[] = [
  ...MAP_SECTIONS.map((id): SectionSource => ({ id, kind: 'section', load: vi.fn() })),
  { id: 'sdr-manager-local', kind: 'sdr-manager-local', load: vi.fn() },
  { id: 'sdr-manager-remote', kind: 'sdr-manager-remote', load: vi.fn() },
]

async function listedIds(): Promise<string[]> {
  const { sectionSources } = await import('./sections')
  return (await sectionSources()).map((source) => source.id)
}

describe('shell/sections', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.doMock('virtual:sentinel-web-remotes', () => ({ webRemotes: generatedRemotes }))
  })
  afterEach(() => {
    vi.doUnmock('virtual:sentinel-web-remotes')
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('asks no backend in specs, loading every remote', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    expect(await listedIds()).toEqual(EVERY_REMOTE)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  describe('which SDR Manager remotes it loads, in the dev server', () => {
    beforeEach(() => {
      vi.stubEnv('MODE', 'development')
    })

    function answer(response: unknown, ok = true): void {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => response }))
    }

    it('asks the backend which parts are deployed', async () => {
      answer({ sections: [] })
      await listedIds()
      expect(fetch).toHaveBeenCalledWith('/api/app/sections')
    })

    it('loads only the SDR Manager remotes the backend lists, and every map section', async () => {
      answer({ sections: [{ id: 'air' }, { id: 'sdr-manager-remote' }] })
      expect(await listedIds()).toEqual([...MAP_SECTIONS, 'sdr-manager-remote'])
    })

    it('loads neither SDR Manager remote when none is deployed', async () => {
      answer({ sections: [{ id: 'space' }] })
      expect(await listedIds()).toEqual(MAP_SECTIONS)
    })

    it('ignores list entries without a usable id', async () => {
      answer({ sections: [null, { id: 7 }, {}, { id: 'sdr-manager-local' }] })
      expect(await listedIds()).toEqual([...MAP_SECTIONS, 'sdr-manager-local'])
    })

    it.each([
      [
        'the request fails',
        () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down'))),
      ],
      ['the backend refuses', () => answer({ sections: [] }, false)],
      ['the answer holds no list', () => answer({ sections: 'nope' })],
    ])('loads both when %s: with no list to go by, nothing is left out', async (_case, arrange) => {
      arrange()
      expect(await listedIds()).toEqual(EVERY_REMOTE)
    })
  })

  it('without an app, has the real platform remotes, which register no map section', async () => {
    vi.doUnmock('virtual:sentinel-web-remotes')
    const { sectionSources } = await import('./sections')
    const { getRegisteredSections } = await import('@sentinel/shell-api/shell/sectionRegistry')
    const pinia = createPinia()
    setActivePinia(pinia)

    const sources = await sectionSources()
    for (const source of sources) (await source.load()).default({ pinia })

    expect(sources.map((source) => source.id)).toEqual([
      'radio',
      'sdr-manager-local',
      'sdr-manager-remote',
    ])
    expect(getRegisteredSections()).toEqual([])
  })
})
