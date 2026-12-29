import { describe, it, expect, beforeEach } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '@sentinel/shell-api/stores/app'
import { registerSettingsSection } from '@sentinel/shell-api/shell/settingsRegistry'
import { useOfferedSettingsSections } from './useOfferedSettingsSections'

// Stand-ins for the sections' own registrations: this repo holds no section.
registerSettingsSection({ key: 'air', label: 'AIR', order: 10, domain: true })
registerSettingsSection({ key: 'sea', label: 'SEA', order: 30, domain: true })

describe('useOfferedSettingsSections', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("lists every registered section, core's App Settings first", () => {
    const { sections } = useOfferedSettingsSections()
    expect(sections.map((section) => section.key)).toEqual(['app', 'air', 'sea'])
  })

  it('offers a section that is not a domain whatever is switched on', () => {
    useAppStore().enabledDomains = []
    const { isSectionOffered } = useOfferedSettingsSections()
    expect(isSectionOffered('app')).toBe(true)
  })

  it("offers a domain's section only while that domain is switched on", () => {
    useAppStore().enabledDomains = ['air']
    const { isSectionOffered } = useOfferedSettingsSections()
    expect(isSectionOffered('air')).toBe(true)
    expect(isSectionOffered('sea')).toBe(false)
  })

  it('offers a setting whenever its page is offered, if it names no section', () => {
    useAppStore().enabledDomains = ['air']
    const { isSettingOffered } = useOfferedSettingsSections()
    expect(isSettingOffered({ section: 'app' })).toBe(true)
    expect(isSettingOffered({ section: 'air' })).toBe(true)
    expect(isSettingOffered({ section: 'sea' })).toBe(false)
  })

  it('offers a setting that names a section only while both it and its page are on', () => {
    const appStore = useAppStore()
    const { isSettingOffered } = useOfferedSettingsSections()
    appStore.enabledDomains = ['air']
    expect(isSettingOffered({ section: 'app', domain: 'air' })).toBe(true)
    expect(isSettingOffered({ section: 'app', domain: 'sea' })).toBe(false)
    expect(isSettingOffered({ section: 'sea', domain: 'air' })).toBe(false)
  })

  it('follows the switched-on domains as they change', async () => {
    const appStore = useAppStore()
    appStore.enabledDomains = ['air', 'sea']
    const { offeredSections } = useOfferedSettingsSections()
    expect(offeredSections.value.map((section) => section.key)).toEqual(['app', 'air', 'sea'])
    appStore.enabledDomains = ['sea']
    await nextTick()
    expect(offeredSections.value.map((section) => section.key)).toEqual(['app', 'sea'])
  })
})
