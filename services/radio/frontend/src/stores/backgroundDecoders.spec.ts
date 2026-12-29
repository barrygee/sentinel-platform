import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { getNamespace, notifySettingsChanged } from '@sentinel/shell-api/services/settingsApi'
import { useBackgroundDecodersStore } from './backgroundDecoders'

vi.mock('@sentinel/shell-api/services/settingsApi', () => ({
  getNamespace: vi.fn(),
  notifySettingsChanged: vi.fn(),
}))

const fetchMock = vi.fn<typeof fetch>()

describe('background decoders store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.mocked(getNamespace).mockReset()
    vi.mocked(notifySettingsChanged).mockReset()
    fetchMock.mockReset().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe.each([
    { kind: 'aprs', other: 'ais', storageKey: 'sdrAprsRadioId', setting: 'aprs_radio_id' },
    { kind: 'ais', other: 'aprs', storageKey: 'sdrAisRadioId', setting: 'ais_radio_id' },
  ] as const)('$kind', ({ kind, other, storageKey, setting }) => {
    it('starts with the radio the browser remembers', () => {
      localStorage.setItem(storageKey, '5')
      const store = useBackgroundDecodersStore()

      expect(store.radioIds[kind]).toBe(5)
      expect(store.radioIds[other]).toBeNull()
    })

    it('starts with none when what is remembered is no radio id', () => {
      localStorage.setItem(storageKey, 'none')

      expect(useBackgroundDecodersStore().radioIds[kind]).toBeNull()
    })

    it('starts on a radio once the hub accepts it', async () => {
      const store = useBackgroundDecodersStore()

      expect(await store.start(kind, 3)).toBe(true)

      const [url, request] = fetchMock.mock.calls[0]!
      expect(url).toBe(`/api/sdr/${kind}/start`)
      expect(request).toMatchObject({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      expect(JSON.parse(request!.body as string)).toEqual({ radio_id: 3 })
      expect(store.radioIds[kind]).toBe(3)
      expect(store.radioIds[other]).toBeNull()
      expect(localStorage.getItem(storageKey)).toBe('3')
      expect(notifySettingsChanged).toHaveBeenCalledOnce()
    })

    it('stops, and forgets the radio', async () => {
      const store = useBackgroundDecodersStore()
      await store.start(kind, 3)
      vi.mocked(notifySettingsChanged).mockClear()

      expect(await store.stop(kind, 3)).toBe(true)

      const [url, request] = fetchMock.mock.lastCall!
      expect(url).toBe(`/api/sdr/${kind}/stop`)
      expect(JSON.parse(request!.body as string)).toEqual({ radio_id: 3 })
      expect(store.radioIds[kind]).toBeNull()
      expect(localStorage.getItem(storageKey)).toBeNull()
      expect(notifySettingsChanged).toHaveBeenCalledOnce()
    })

    it('takes the radio the backend saved over the one the browser remembers', async () => {
      localStorage.setItem(storageKey, '5')
      vi.mocked(getNamespace).mockResolvedValue({ [setting]: 9 })
      const store = useBackgroundDecodersStore()

      await store.refresh(kind)

      expect(getNamespace).toHaveBeenCalledWith('sdr')
      expect(store.radioIds[kind]).toBe(9)
      expect(localStorage.getItem(storageKey)).toBe('9')
    })

    it.each([[{}], [{ [setting]: null }], [{ [setting]: '9' }]])(
      'forgets the radio when the backend saved %j',
      async (settings) => {
        localStorage.setItem(storageKey, '5')
        vi.mocked(getNamespace).mockResolvedValue(settings)
        const store = useBackgroundDecodersStore()

        await store.refresh(kind)

        expect(store.radioIds[kind]).toBeNull()
        expect(localStorage.getItem(storageKey)).toBeNull()
      },
    )
  })

  it('keeps the radio when the settings cannot be read', async () => {
    localStorage.setItem('sdrAisRadioId', '5')
    vi.mocked(getNamespace).mockResolvedValue(null)
    const store = useBackgroundDecodersStore()

    await store.refresh('ais')

    expect(store.radioIds.ais).toBe(5)
  })

  it('leaves the cache alone when the backend agrees with it', async () => {
    localStorage.setItem('sdrAisRadioId', '5')
    vi.mocked(getNamespace).mockResolvedValue({ ais_radio_id: 5 })
    const store = useBackgroundDecodersStore()
    const setItem = vi.spyOn(localStorage, 'setItem')

    await store.refresh('ais')

    expect(setItem).not.toHaveBeenCalled()
  })

  describe.each([
    ['refuses', () => Promise.resolve(new Response('{}', { status: 409 }))],
    ['cannot be reached', () => Promise.reject(new TypeError('offline'))],
  ])('when the hub %s', (_case, answer) => {
    it('locks no radio on a start', async () => {
      fetchMock.mockImplementation(answer)
      const store = useBackgroundDecodersStore()

      expect(await store.start('ais', 3)).toBe(false)

      expect(store.radioIds.ais).toBeNull()
      expect(notifySettingsChanged).not.toHaveBeenCalled()
    })

    it('frees the radio on a stop all the same', async () => {
      localStorage.setItem('sdrAisRadioId', '3')
      fetchMock.mockImplementation(answer)
      const store = useBackgroundDecodersStore()

      expect(await store.stop('ais', 3)).toBe(false)

      expect(store.radioIds.ais).toBeNull()
      expect(notifySettingsChanged).not.toHaveBeenCalled()
    })
  })

  it('works without browser storage', async () => {
    const refuse = () => {
      throw new DOMException('SecurityError')
    }
    vi.spyOn(localStorage, 'getItem').mockImplementation(refuse)
    vi.spyOn(localStorage, 'setItem').mockImplementation(refuse)
    vi.spyOn(localStorage, 'removeItem').mockImplementation(refuse)
    const store = useBackgroundDecodersStore()
    expect(store.radioIds.ais).toBeNull()

    expect(await store.start('ais', 3)).toBe(true)
    expect(store.radioIds.ais).toBe(3)
    expect(await store.stop('ais', 3)).toBe(true)
    expect(store.radioIds.ais).toBeNull()
  })
})
