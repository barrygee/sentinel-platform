import { describe, it, expect, afterEach, vi } from 'vitest'
import { computed } from 'vue'
import { getCapability, provideCapability } from './capabilities'
import type { ListeningCapability } from './listeningCapability'

function fakeRadio(): ListeningCapability {
  return {
    connected: false,
    tune: () => undefined,
    restore: () => undefined,
    frequencies: {
      ensureLoaded: () => undefined,
      has: () => false,
      save: async () => undefined,
      remove: async () => undefined,
      ensureGroup: async () => 1,
    },
  }
}

const withdrawals: Array<() => void> = []
afterEach(() => {
  while (withdrawals.length) withdrawals.pop()!()
})

describe('shell/capabilities', () => {
  it('has no provider until a section offers one', () => {
    expect(getCapability('listening')).toBeUndefined()
  })

  it('returns the provided implementation', () => {
    const radio = fakeRadio()
    withdrawals.push(provideCapability('listening', radio))
    expect(getCapability('listening')).toBe(radio)
  })

  it('withdrawing removes the provider', () => {
    const withdraw = provideCapability('listening', fakeRadio())
    withdraw()
    expect(getCapability('listening')).toBeUndefined()
  })

  it('refuses a second provider for the same capability', () => {
    withdrawals.push(provideCapability('listening', fakeRadio()))
    expect(() => provideCapability('listening', fakeRadio())).toThrow(
      'Capability "listening" is already provided',
    )
  })

  it('a stale withdraw does not remove a newer provider', () => {
    const withdrawFirst = provideCapability('listening', fakeRadio())
    withdrawFirst()
    const second = fakeRadio()
    withdrawals.push(provideCapability('listening', second))

    withdrawFirst()

    expect(getCapability('listening')).toBe(second)
  })

  it('lookups are reactive, so the UI follows a provider arriving and leaving', () => {
    const available = computed(() => getCapability('listening') !== undefined)
    expect(available.value).toBe(false)

    const withdraw = provideCapability('listening', fakeRadio())
    expect(available.value).toBe(true)

    withdraw()
    expect(available.value).toBe(false)
  })

  it('keeps each capability separate: radioSites is provided on its own', () => {
    const radioSites = {
      listSites: async () => [],
      listDevices: async () => ({ hostCount: 0, hosts: [] }),
      listHosts: async () => [],
      getHostDevices: vi.fn(),
      getHostDeviceRecords: vi.fn(),
      patchHostDevice: vi.fn(),
      flashHostDeviceSerial: async () => {},
      onHostsChanged: () => () => {},
      hostEditor: { HostHeader: {}, NewHostForm: {} },
    }
    withdrawals.push(provideCapability('radioSites', radioSites))

    expect(getCapability('radioSites')).toBe(radioSites)
    expect(getCapability('listening')).toBeUndefined()
  })

  it('keeps thisMachineSdrs separate from the other capabilities', () => {
    const thisMachineSdrs = { DevicesPanel: {} }
    withdrawals.push(provideCapability('thisMachineSdrs', thisMachineSdrs))
    expect(getCapability('thisMachineSdrs')).toBe(thisMachineSdrs)
    expect(getCapability('radioSites')).toBeUndefined()
  })
})
