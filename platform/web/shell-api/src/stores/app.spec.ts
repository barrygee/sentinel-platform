import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAppStore } from './app'

const registry = vi.hoisted(() => ({ sectionIds: [] as string[] }))
vi.mock('@sentinel/shell-api/shell/sectionRegistry', () => ({
  getSectionRoutes: () => registry.sectionIds.map((id) => ({ meta: { domain: id } })),
}))

describe('app store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    registry.sectionIds = []
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('has the expected initial state', () => {
    const store = useAppStore()
    expect(store.enabledDomains).toEqual(['air', 'space', 'sea', 'comms', 'sdr'])
    expect(store.notificationSound).toBe(true)
    expect(store.sideMenuOpen).toBe(true)
    expect(store.machineName).toBe('')
    expect(store.thisMachineLabel).toBe('This machine')
  })

  it('toggleSideMenu flips the map right-rail visibility', () => {
    const store = useAppStore()
    expect(store.sideMenuOpen).toBe(true)
    store.toggleSideMenu()
    expect(store.sideMenuOpen).toBe(false)
    store.toggleSideMenu()
    expect(store.sideMenuOpen).toBe(true)
  })

  it('reads notificationSound=false from localStorage on creation', () => {
    localStorage.setItem('appNotificationSound', '0')
    const store = useAppStore()
    expect(store.notificationSound).toBe(false)
  })

  it('defaults notificationSound to true when localStorage access throws', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('SecurityError')
    })
    const store = useAppStore()
    expect(store.notificationSound).toBe(true)
  })

  it('setNotificationSound updates state and persists to localStorage', () => {
    const store = useAppStore()
    store.setNotificationSound(true)
    expect(store.notificationSound).toBe(true)
    expect(localStorage.getItem('appNotificationSound')).toBe('1')
    store.setNotificationSound(false)
    expect(store.notificationSound).toBe(false)
    expect(localStorage.getItem('appNotificationSound')).toBe('0')
  })

  it('setEnabledDomains replaces the enabled domains', () => {
    const store = useAppStore()
    store.setEnabledDomains(['sdr'])
    expect(store.enabledDomains).toEqual(['sdr'])
  })

  it('firstEnabledDomain returns the first enabled domain', () => {
    const store = useAppStore()
    store.setEnabledDomains(['space', 'air'])
    expect(store.firstEnabledDomain()).toBe('space')
  })

  it('firstEnabledDomain skips enabled domains this app has no section for', () => {
    registry.sectionIds = ['sea', 'space']
    // As before the settings are read: every section there is, Air first.
    expect(useAppStore().firstEnabledDomain()).toBe('space')
  })

  it('firstEnabledDomain is a section the app has when none of them is enabled', () => {
    registry.sectionIds = ['space', 'sea']
    const store = useAppStore()
    store.setEnabledDomains(['air'])
    expect(store.firstEnabledDomain()).toBe('space')
    store.setEnabledDomains([])
    expect(store.firstEnabledDomain()).toBe('space')
  })

  it('firstEnabledDomain falls back to "air" with no section registered and none enabled', () => {
    const store = useAppStore()
    store.setEnabledDomains([])
    expect(store.firstEnabledDomain()).toBe('air')
  })

  describe('hydrateNotificationSoundFromDb', () => {
    it('adopts the DB value when it differs from the current state', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notificationSound: false }) }),
      )
      const store = useAppStore()
      await store.hydrateNotificationSoundFromDb()
      expect(store.notificationSound).toBe(false)
      expect(localStorage.getItem('appNotificationSound')).toBe('0')
    })

    it('leaves state unchanged when the response is not ok', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
      const store = useAppStore()
      await store.hydrateNotificationSoundFromDb()
      expect(store.notificationSound).toBe(true)
    })

    it('leaves state unchanged when the DB value matches the current state', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notificationSound: true }) }),
      )
      const store = useAppStore()
      const setSpy = vi.spyOn(store, 'setNotificationSound')
      await store.hydrateNotificationSoundFromDb()
      expect(store.notificationSound).toBe(true)
      expect(setSpy).not.toHaveBeenCalled()
    })

    it('swallows fetch errors (offline / transient)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
      const store = useAppStore()
      await expect(store.hydrateNotificationSoundFromDb()).resolves.toBeUndefined()
      expect(store.notificationSound).toBe(true)
    })
  })

  describe('machine name', () => {
    it('setMachineName stores the trimmed name and the label follows it', () => {
      const store = useAppStore()
      store.setMachineName('  Home base ')
      expect(store.machineName).toBe('Home base')
      expect(store.thisMachineLabel).toBe('Home base (This machine)')
    })

    it('cuts a name longer than the limit', () => {
      const store = useAppStore()
      store.setMachineName('x'.repeat(80))
      expect(store.machineName).toBe('x'.repeat(64))
    })

    it.each([undefined, null, 42, { name: 'a' }])(
      'treats a stored value that is not text (%j) as unnamed',
      (value) => {
        const store = useAppStore()
        store.setMachineName('Home')
        store.setMachineName(value)
        expect(store.machineName).toBe('')
        expect(store.thisMachineLabel).toBe('This machine')
      },
    )

    it('hydrateMachineNameFromDb adopts the stored name', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: true, json: async () => ({ machineName: 'Shed' }) }),
      )
      const store = useAppStore()
      await store.hydrateMachineNameFromDb()
      expect(store.machineName).toBe('Shed')
    })

    it('hydrateMachineNameFromDb leaves the name alone when the settings cannot be read', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
      const store = useAppStore()
      store.setMachineName('Home')
      await store.hydrateMachineNameFromDb()
      expect(store.machineName).toBe('Home')
    })
  })
})
