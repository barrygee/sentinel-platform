import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { computed } from 'vue'
import { listRadios, type SdrRadioRecord } from '@sentinel/shell-api/services/radiosApi'
import { createReceiversCapability } from './receiversCapability'

vi.mock('@sentinel/shell-api/services/radiosApi', () => ({ listRadios: vi.fn() }))

const RADIO: SdrRadioRecord = {
  id: 3,
  name: 'Roof',
  host: '192.0.2.4',
  port: 1234,
  description: '',
  enabled: true,
  bandwidth: null,
  rf_gain: null,
  agc: null,
  sdr_manager_host_id: 7,
  sdr_manager_device_id: 'serial:AIS-01',
  notes: '',
  antenna: '',
  visibility: 'public',
  latitude: 51.5,
  longitude: -0.1,
  device_available: true,
}

describe('the receivers capability', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.mocked(listRadios).mockReset()
  })

  it('summarises every radio, disabled ones included', async () => {
    vi.mocked(listRadios).mockResolvedValue([RADIO, { ...RADIO, id: 4, enabled: false }])

    const radios = await createReceiversCapability().listRadios()

    expect(radios).toEqual([
      {
        id: 3,
        name: 'Roof',
        enabled: true,
        available: true,
        sdrManagerHostId: 7,
        sdrManagerDeviceId: 'serial:AIS-01',
        host: '192.0.2.4',
        port: 1234,
        latitude: 51.5,
        longitude: -0.1,
      },
      expect.objectContaining({ id: 4, enabled: false }),
    ])
  })

  it('is unavailable only when the hub says so, and has null for what is not set', async () => {
    const plain: SdrRadioRecord = { ...RADIO, sdr_manager_host_id: null }
    plain.sdr_manager_device_id = null
    delete plain.latitude
    delete plain.longitude
    delete plain.device_available
    vi.mocked(listRadios).mockResolvedValue([plain, { ...RADIO, device_available: false }])

    const [first, second] = await createReceiversCapability().listRadios()

    expect(first).toMatchObject({
      available: true,
      sdrManagerHostId: null,
      sdrManagerDeviceId: null,
      latitude: null,
      longitude: null,
    })
    expect(second!.available).toBe(false)
  })

  it('passes a failed read on', async () => {
    vi.mocked(listRadios).mockRejectedValue(new Error('offline'))

    await expect(createReceiversCapability().listRadios()).rejects.toThrow('offline')
  })

  it('runs the decoders through the hub, and reports the change reactively', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === '/api/settings/sdr'
        ? new Response(JSON.stringify({ aprs_radio_id: 8 }))
        : new Response('{}'),
    )
    vi.stubGlobal('fetch', fetchMock)
    const { decoders } = createReceiversCapability()
    const aisRadioId = computed(() => decoders.activeRadioId('ais'))
    expect(aisRadioId.value).toBeNull()

    expect(await decoders.start('ais', 3)).toBe(true)
    expect(aisRadioId.value).toBe(3)

    expect(await decoders.stop('ais', 3)).toBe(true)
    expect(aisRadioId.value).toBeNull()

    await decoders.refresh('aprs')
    expect(decoders.activeRadioId('aprs')).toBe(8)
    vi.unstubAllGlobals()
  })
})
