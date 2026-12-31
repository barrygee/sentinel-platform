import { ref, type Ref } from 'vue'
import {
  registerSettingItems,
  registerSettingsSection,
} from '@sentinel/shell-api/shell/settingsRegistry'
import type { SidebarFilterSubTabs } from '@sentinel/shell-api/shell/sidebarRegistry'
import type { SettingItem } from '@sentinel/shell-api/types/settings'

/**
 * Stand-ins for what sections register with the shell. This repo holds no
 * section, so the shell's specs exercise its registries with these; each
 * section's own specs pin what it really registers.
 */

const CONTROL = { component: { render: () => null } }

/** One stand-in setting; `label` doubles as what the search box finds. */
function setting(
  section: string,
  id: string,
  label: string,
  place: Pick<SettingItem, 'groupLabel' | 'page'> = {},
): SettingItem {
  const sectionLabel = section.toUpperCase()
  return { section, sectionLabel, id, label, desc: '', control: CONTROL, ...place }
}

/** Registers a Settings page for each of the five sections. COMMS's has pages of its own. */
export function registerStandInSettings(): void {
  for (const [index, key] of ['air', 'space', 'sea', 'comms', 'sdr'].entries()) {
    registerSettingsSection({
      key,
      label: key.toUpperCase(),
      order: (index + 1) * 10,
      domain: true,
    })
  }
  registerSettingItems([
    setting('air', 'air-source', 'ADS-B SDR source', { groupLabel: 'DATA SOURCES' }),
    setting('air', 'air-alerts', 'Overhead', { groupLabel: 'ALERTS' }),
    setting('space', 'space-tle', 'Uncategorised satellites'),
    setting('sea', 'sea-source', 'AIS SDR source', { groupLabel: 'DATA SOURCES' }),
    setting('comms', 'mesh-radio', 'Companion', { page: 'MESHCORE', groupLabel: 'RADIO' }),
    setting('comms', 'mesh-map', 'Links', { page: 'MESHCORE', groupLabel: 'MAP' }),
    setting('comms', 'aprs-channel', 'Channel', { page: 'APRS', groupLabel: 'APRS' }),
    setting('sdr', 'sdr-options', 'SDR options'),
  ])
}

/**
 * FILTER sub-tabs for a section: `list` has a pane, `map` has none (as a layer
 * that is the whole map has none), and `list:nested` shows only under `list`.
 */
export function standInFilterSubTabs(): SidebarFilterSubTabs & { chosen: Ref<string | null> } {
  const chosen = ref<string | null>(null)
  return {
    chosen,
    tabs: () => [
      { id: 'list', label: 'LIST' },
      ...(chosen.value?.startsWith('list')
        ? [{ id: 'list:nested', label: 'NESTED', nested: true }]
        : []),
      { id: 'map', label: 'MAP' },
      { id: 'off', label: 'OFF — NOT SET UP', disabled: true },
    ],
    hasPane: () => chosen.value !== 'map',
    isActive: (id) => chosen.value === id,
    select: (id) => {
      chosen.value = id
    },
    icon: { props: ['category'], template: '<svg aria-hidden="true" />' },
  }
}
