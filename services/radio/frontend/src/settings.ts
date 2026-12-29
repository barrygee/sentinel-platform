import {
  registerSettingItems,
  registerSettingsSection,
} from '@sentinel/shell-api/shell/settingsRegistry'
import {
  SDR_SETTINGS_POSITIONS,
  SDR_SETTINGS_SECTION,
} from '@sentinel/shell-api/shell/sdrSettingsSection'
import SdrDevicesControl from './settings/SdrDevicesControl.vue'

/**
 * The Radios card of Settings › SDR. It lists the Sentinel hosts too, through
 * sdr-manager-remote's `radioSites` capability, and this machine's SDRs inside
 * its host, through sdr-manager-local's `thisMachineSdrs`. The SDR section and
 * sdr-manager-local add their own cards to the same page.
 */
export function registerRadioSettings(): void {
  registerSettingsSection({ ...SDR_SETTINGS_SECTION })
  registerSettingItems([
    {
      section: SDR_SETTINGS_SECTION.key,
      sectionLabel: SDR_SETTINGS_SECTION.label,
      id: 'sdr-devices',
      label: 'Radios',
      // No title or description: the DEVICES heading above says what it is,
      // and each SDR host's own row says where its SDRs come from. The words
      // stay as search terms so the card is still findable.
      desc: '',
      hideLabel: true,
      searchTerms:
        'radios sdr devices manual radios rtl_tcp address add sdr mirror sdr hosts remote sdr hosts register raspberry pi sentry sdr manager this machine computer shares',
      // `stage`: a host's edits, staged by its title row, saved by APPLY CHANGES.
      control: { component: SdrDevicesControl, emits: ['stage'], layout: 'half' },
      groupLabel: 'DEVICES',
      position: SDR_SETTINGS_POSITIONS.devices,
    },
  ])
}
