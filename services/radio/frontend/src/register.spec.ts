import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

/** The radio hub's `./register` entry, with the shell's registries fresh for each test. */
async function loadModules() {
  const { default: register } = await import('./register')
  const { getCapability } = await import('@sentinel/shell-api/shell/capabilities')
  const { getRegisteredSections } = await import('@sentinel/shell-api/shell/sectionRegistry')
  const registry = await import('@sentinel/shell-api/shell/settingsRegistry')
  const pinia = createPinia()
  setActivePinia(pinia)
  return { register, getCapability, getRegisteredSections, registry, pinia }
}

describe('register (radio hub)', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    localStorage.clear()
  })

  it('adds the Radios card to a Settings page that does not depend on the SDR section', async () => {
    const { register, registry, pinia } = await loadModules()
    const { default: SdrDevicesControl } = await import('./settings/SdrDevicesControl.vue')

    register({ pinia })

    expect(registry.getSettingsSections()).toEqual([
      { key: 'sdr', label: 'SDR', order: 50, domain: false },
    ])
    const [card, ...others] = registry.getSettingItems()
    expect(others).toEqual([])
    expect(card).toMatchObject({ id: 'sdr-devices', section: 'sdr', label: 'Radios' })
    expect(card!.domain).toBeUndefined()
    expect(card!.control.component).toBe(SdrDevicesControl)
    expect(card!.control.emits).toEqual(['stage'])
  })

  it('shares the page with whichever part registered it first', async () => {
    const { register, registry, pinia } = await loadModules()
    const { SDR_SETTINGS_SECTION } = await import('@sentinel/shell-api/shell/sdrSettingsSection')
    registry.registerSettingsSection({ ...SDR_SETTINGS_SECTION })

    register({ pinia })

    expect(registry.getSettingsSections()).toHaveLength(1)
  })

  it('provides the radios, but not listening, and registers no map section', async () => {
    const { register, getCapability, getRegisteredSections, pinia } = await loadModules()

    register({ pinia })

    expect(getCapability('receivers')?.decoders.activeRadioId('ais')).toBeNull()
    expect(getCapability('listening')).toBeUndefined()
    expect(getRegisteredSections()).toEqual([])
  })

  it('refuses to run on a Pinia other than the shell’s, leaving nothing registered', async () => {
    const { register, getCapability, registry } = await loadModules()

    expect(() => register({ pinia: createPinia() })).toThrow()
    expect(getCapability('receivers')).toBeUndefined()
    expect(registry.getSettingItems()).toEqual([])
  })
})
