import { listRadios } from '@sentinel/shell-api/services/radiosApi'
import type { ReceiversCapability } from '@sentinel/shell-api/shell/receiversCapability'
import { useBackgroundDecodersStore } from './stores/backgroundDecoders'

/** Builds the `receivers` capability over the radio hub's API. */
export function createReceiversCapability(): ReceiversCapability {
  return {
    decoders: {
      activeRadioId: (kind) => useBackgroundDecodersStore().radioIds[kind],
      refresh: (kind) => useBackgroundDecodersStore().refresh(kind),
      start: (kind, radioId) => useBackgroundDecodersStore().start(kind, radioId),
      stop: (kind, radioId) => useBackgroundDecodersStore().stop(kind, radioId),
    },
    async listRadios() {
      const records = await listRadios()
      return records.map((record) => ({
        id: record.id,
        name: record.name,
        enabled: record.enabled,
        available: record.device_available !== false,
        sdrManagerHostId: record.sdr_manager_host_id ?? null,
        sdrManagerDeviceId: record.sdr_manager_device_id ?? null,
        host: record.host,
        port: record.port,
        latitude: record.latitude ?? null,
        longitude: record.longitude ?? null,
      }))
    },
  }
}
