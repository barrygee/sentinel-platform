import { describe, it, expect, vi } from 'vitest'

// Same coverage-merge reasoning as SettingsPanel.spec: these two own large
// sub-trees covered by their own specs, so stand-ins keep a second,
// differently-offset coverage record out of this worker.
vi.mock('./ExportAllControl.vue', () => ({ default: { name: 'ExportAllControl' } }))
vi.mock('./offline-maps/OfflineMapsSettings.vue', () => ({
  default: { name: 'OfflineMapsSettings' },
}))
// So Secure Connection's summary can be read for an HTTPS page too (jsdom's is HTTP).
vi.mock('./pageLocation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pageLocation')>()),
  isPageEncrypted: vi.fn(() => false),
}))

import type { SettingControl } from '@sentinel/shell-api/types/settings'
import { getSettingItems, getSettingsSections } from '@sentinel/shell-api/shell/settingsRegistry'
import './appSettings'
import { registerRadioSettings } from '@sentinel/radio/settings'
import SdrDevicesControl from '@sentinel/radio/settings/SdrDevicesControl.vue'
import { registerSdrManagerLocalSettings } from '@sentinel/sdr-manager-local/settings'
import ConfigCurrentControl from './ConfigCurrentControl.vue'
import MachineNameControl from './MachineNameControl.vue'
import ExportAllControl from './ExportAllControl.vue'
import HttpsControl from './HttpsControl.vue'
import LocationControl from './LocationControl.vue'
import MapBasemapLayersControl from './MapBasemapLayersControl.vue'
import MapThemeControl from './MapThemeControl.vue'
import NotificationSoundControl from './NotificationSoundControl.vue'
import NotificationSubscriptionsControl from './NotificationSubscriptionsControl.vue'
import OfflineMapsSettings from './offline-maps/OfflineMapsSettings.vue'
import RangeRingOriginControl from './RangeRingOriginControl.vue'
import ConsolePasswordControl from '@sentinel/sdr-manager-local/components/auth/ConsolePasswordControl.vue'
import PrivateAccessControl from '@sentinel/sdr-manager-local/components/privateAccess/PrivateAccessControl.vue'
import ConfigTransferControl from '@sentinel/sdr-manager-local/components/config/ConfigTransferControl.vue'

// The platform's own settings, as each remote's register() adds them at boot. A
// section's own specs pin what it adds.
registerRadioSettings()
// sdr-manager-local registers after the radio hub here, as it may at boot;
// its cards still land inside App Settings' ACCESS and CONFIGURATION groups
// (positions). Its SDRs and sdr-manager-remote's hosts add no cards: both are
// listed in the radios card, through capabilities.
registerSdrManagerLocalSettings()

/**
 * The platform's Settings catalogue as its parts register it (F3). This pins
 * which control edits each setting, with which props, which panel events it
 * uses and its card layout — what `SettingRow`'s type dispatch and layout
 * sets used to decide — so moving a setting between modules can't silently
 * change how it is edited.
 */
const EXPECTED: Array<[section: string, id: string, control: SettingControl]> = [
  ['app', 'map-theme', { component: MapThemeControl, emits: ['stage'], inline: true }],
  [
    'app',
    'notification-sound',
    { component: NotificationSoundControl, emits: ['stage'], inline: true },
  ],
  [
    'app',
    'notification-subscriptions',
    { component: NotificationSubscriptionsControl, emits: ['stage'] },
  ],
  [
    'app',
    'machine-name',
    { component: MachineNameControl, emits: ['stage'], layout: 'half', naturalHeight: true },
  ],
  [
    'app',
    'location',
    { component: LocationControl, emits: ['stage'], layout: 'half', naturalHeight: true },
  ],
  [
    'app',
    'map-basemap-layers',
    { component: MapBasemapLayersControl, emits: ['stage'], layout: 'half', naturalHeight: true },
  ],
  [
    'app',
    'range-ring-origin',
    { component: RangeRingOriginControl, emits: ['stage'], layout: 'half', naturalHeight: true },
  ],
  ['app', 'offline-maps', { component: OfflineMapsSettings, layout: 'full', naturalHeight: true }],
  // ACCESS: sdr-manager-local's password and allowed Sentinels around core's
  // Secure Connection, pinned by position. No hotspot: SDR Manager-only mode's.
  [
    'app',
    'sdr-manager-local-console-password',
    {
      component: ConsolePasswordControl,
      props: { signInHere: true },
      layout: 'half',
      naturalHeight: true,
      collapsible: {},
    },
  ],
  [
    'app',
    'sdr-manager-local-private-access',
    { component: PrivateAccessControl, layout: 'half', naturalHeight: true, collapsible: {} },
  ],
  [
    'app',
    'https',
    {
      component: HttpsControl,
      layout: 'full',
      naturalHeight: true,
      collapsible: {},
    },
  ],
  // CONFIGURATION: core's export and settings file, then this machine's SDR Manager file.
  ['app', 'export-all', { component: ExportAllControl }],
  [
    'app',
    'config-current',
    {
      component: ConfigCurrentControl,
      emits: ['stage'],
      layout: 'full',
      naturalHeight: true,
      collapsible: { lazy: true },
    },
  ],
  [
    'app',
    'sdr-manager-local-configuration',
    {
      component: ConfigTransferControl,
      emits: ['stage'],
      layout: 'half',
      naturalHeight: true,
      collapsible: { lazy: true },
    },
  ],
  ['sdr', 'sdr-devices', { component: SdrDevicesControl, emits: ['stage'], layout: 'half' }],
]

describe('Settings catalogue', () => {
  it('offers the core section and the shared SDR page, with no SDR Manager page', () => {
    expect(getSettingsSections()).toEqual([
      { key: 'app', label: 'App Settings', order: 0, domain: false },
      { key: 'sdr', label: 'SDR', order: 50, domain: false },
    ])
  })

  it('lists every setting, section by section, in order', () => {
    expect(getSettingItems().map((item) => [item.section, item.id])).toEqual(
      EXPECTED.map(([section, id]) => [section, id]),
    )
  })

  it.each(EXPECTED)('%s / %s is edited by the right control', async (_section, id, control) => {
    const item = getSettingItems().find((candidate) => candidate.id === id)!
    // The map's settings are async components (they load map-kit): compare the
    // component the loader resolves to. Vue unwraps a real module's default
    // export, but not a vi.mock stand-in's.
    const asyncLoader = (
      item.control.component as { __asyncLoader?: () => Promise<{ default?: unknown }> }
    ).__asyncLoader
    const loaded = asyncLoader ? await asyncLoader() : undefined
    const component = loaded ? (loaded.default ?? loaded) : item.control.component
    expect({ ...item.control, component }).toEqual(control)
  })

  it('keeps this machine’s certificate in one Secure Connection card under ACCESS', () => {
    const items = getSettingItems()
    const certificate = items.find((item) => item.id === 'https')!
    expect(certificate).toMatchObject({
      label: 'Secure Connection (HTTPS)',
      groupLabel: 'ACCESS',
    })
    // The words the old Certificate cards were found by.
    for (const word of ['certificate', 'fingerprint', 'sha-256', 'sdr manager', 'https']) {
      expect(certificate.searchTerms).toContain(word)
    }
  })

  it('groups App Settings by what users look for, every card naming its group', () => {
    const groups = getSettingItems()
      .filter((item) => item.section === 'app')
      .map((item) => [item.id, item.groupLabel])
    expect(groups).toEqual(
      expect.arrayContaining([
        ['machine-name', 'NAME & LOCATION'],
        ['location', 'NAME & LOCATION'],
        ['sdr-manager-local-console-password', 'ACCESS'],
        ['sdr-manager-local-private-access', 'ACCESS'],
        ['https', 'ACCESS'],
        ['export-all', 'CONFIGURATION'],
        ['config-current', 'CONFIGURATION'],
        ['sdr-manager-local-configuration', 'CONFIGURATION'],
      ]),
    )
  })

  it('finds the renamed cards by their old names too', () => {
    const terms = (id: string) => getSettingItems().find((item) => item.id === id)!.searchTerms
    expect(terms('config-current')).toContain('application config')
    expect(terms('export-all')).toContain('configuration')
    expect(terms('sdr-manager-local-console-password')).toContain('console password')
    expect(terms('sdr-manager-local-private-access')).toContain('private access')
  })

  // The folded card shows only its title: whether the page is encrypted is
  // said by the ACCESS attention notice instead, not a summary beside it.
  it('folds Secure Connection with no summary beside its title', () => {
    const collapsible = getSettingItems().find((item) => item.id === 'https')!.control.collapsible
    expect(collapsible).toBeDefined()
    expect(collapsible!.summary).toBeUndefined()
  })

  it('flags Secure Connection for attention only while the page is unencrypted', async () => {
    const { isPageEncrypted } = await import('./pageLocation')
    const attention = getSettingItems().find((item) => item.id === 'https')!.attention!
    vi.mocked(isPageEncrypted).mockReturnValue(false)
    expect(attention()).toMatch(/isn’t encrypted/)
    vi.mocked(isPageEncrypted).mockReturnValue(true)
    expect(attention()).toBeUndefined()
  })

  it('flags no other setting for attention', () => {
    expect(
      getSettingItems()
        .filter((item) => item.attention)
        .map((item) => item.id),
    ).toEqual(['https'])
  })

  it('labels every item with its section’s nav label', () => {
    const labels = new Map(getSettingsSections().map((section) => [section.key, section.label]))
    for (const item of getSettingItems()) expect(item.sectionLabel).toBe(labels.get(item.section))
  })
})
