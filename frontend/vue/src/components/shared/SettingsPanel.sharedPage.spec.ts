import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import {
  registerSettingItems,
  registerSettingsSection,
} from '@sentinel/shell-api/shell/settingsRegistry'
import { useAppStore } from '@sentinel/shell-api/stores/app'
import SettingsPanel from './SettingsPanel.vue'

// Not what this spec is about, and loading it here skews its own coverage.
vi.mock('./settings/ExportAllControl.vue', () => ({ default: { name: 'ExportAllControl' } }))

/**
 * Settings › SDR as several parts fill it: the radio hub's card, which every
 * app with a radio needs, and a card of the SDR section's own.
 */
registerSettingsSection({ key: 'sdr', label: 'SDR', order: 50, domain: false })
const CONTROL = { component: { render: () => null } }
registerSettingItems([
  {
    section: 'sdr',
    sectionLabel: 'SDR',
    id: 'radios',
    label: 'Radios',
    desc: '',
    control: CONTROL,
  },
  {
    section: 'sdr',
    sectionLabel: 'SDR',
    id: 'waterfall',
    label: 'Waterfall',
    desc: '',
    domain: 'sdr',
    attention: () => 'Waterfall needs a look',
    control: CONTROL,
  },
])

/** The panel on Settings › SDR, and the ids of the cards it lists. */
async function openSdrPage(enabledDomains: string[]) {
  useAppStore().enabledDomains = enabledDomains
  const wrapper = mount(SettingsPanel, {
    global: { stubs: { SettingRow: true, RouterLink: RouterLinkStub } },
  })
  const button = wrapper
    .findAll('button.settings-nav-item')
    .find((candidate) => candidate.text().includes('SDR'))
  await button!.trigger('click')
  const cardIds = () =>
    wrapper
      .findAllComponents({ name: 'SettingRow' })
      .map((row) => (row.props('item') as { id: string }).id)
  return { wrapper, cardIds }
}

describe('a Settings page several parts share', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('has every card while the section is on', async () => {
    const { wrapper, cardIds } = await openSdrPage(['sea', 'sdr'])

    expect(cardIds()).toEqual(['radios', 'waterfall'])
    expect(wrapper.text()).toContain('Waterfall needs a look')
  })

  it("stays without the section, less that section's cards and warnings", async () => {
    const { wrapper, cardIds } = await openSdrPage(['sea'])

    expect(cardIds()).toEqual(['radios'])
    expect(wrapper.text()).not.toContain('Waterfall needs a look')
  })

  it("finds the section's cards in a search only while it is on", async () => {
    const off = await openSdrPage(['sea'])
    await off.wrapper.get('input[type="search"], input').setValue('waterfall')
    expect(off.cardIds()).toEqual([])

    const on = await openSdrPage(['sdr'])
    await on.wrapper.get('input[type="search"], input').setValue('waterfall')
    expect(on.cardIds()).toEqual(['waterfall'])
  })
})
