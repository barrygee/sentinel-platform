/**
 * The Settings › SDR nav entry, shared by the remotes that fill it in the full
 * app: the radio hub (the Radios card), the SDR section (its options and
 * frequency data) and sdr-manager-local (this machine's cards). sdr-manager-remote adds no card:
 * its hosts appear in the Radios card through the `radioSites` capability.
 * Each registers this identical entry, and whichever loads first creates it
 * (`registerSettingsSection` accepts an identical re-registration). Here, not
 * in any one remote, because none may import another.
 *
 * Not a domain's page: every section with a decoder needs its radios, whether
 * or not the SDR section is there or switched on. The SDR section's own cards
 * name it as their `domain` instead.
 */
export const SDR_SETTINGS_SECTION = {
  key: 'sdr',
  label: 'SDR',
  order: 50,
  domain: false,
} as const

/**
 * Where each remote's groups sit on the SDR page (`SettingItem.position`).
 * The remotes register in whatever order the service registry lists them, so
 * without these this machine's cards could land above Radios.
 */
export const SDR_SETTINGS_POSITIONS = {
  devices: 10,
  thisMachine: 30,
  options: 40,
  frequencyData: 50,
} as const
