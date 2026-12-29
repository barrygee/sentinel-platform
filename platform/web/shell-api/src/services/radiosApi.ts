/**
 * Typed client for the radio hub's `/api/sdr/radios` + `/api/sdr/status/{id}` —
 * Sentinel's own configured-radio list. One function per route, typed shapes,
 * silent null/false on failure: the controls treat a failed request as
 * "nothing changed" rather than showing a network error.
 *
 * Here, not in the radio hub's web package, because the SDR section tunes with
 * these records too and neither may import the other.
 *
 * A radio created from an SDR-Manager-mirrored device carries `sdr_manager_host_id`/
 * `sdr_manager_device_id` (ADR-0009); a manually-entered radio leaves both null and
 * behaves exactly as it always has.
 */
import { notifySettingsChanged } from '@sentinel/shell-api/services/settingsApi'

export interface SdrRadioRecord {
  id: number
  name: string
  host: string
  port: number
  description: string
  enabled: boolean
  bandwidth: number | null
  rf_gain: number | null
  agc: boolean | null
  sdr_manager_host_id: number | null
  sdr_manager_device_id: string | null
  notes: string
  antenna: string
  visibility: 'public' | 'private'
  /** Where a radio added by IP and port is, so maps show it; both or neither. */
  latitude?: number | null
  longitude?: number | null
  created_at?: number
  /**
   * Whether the SDR Manager device this radio mirrors is currently usable.
   *
   * Computed by the backend against the live fleet snapshot, not stored: a
   * dongle can be unplugged, disabled or replugged elsewhere at any moment, and
   * the point of reporting it is to grey the radio out rather than let the
   * operator discover it by a connection that can only fail. Always true for a
   * manually-entered radio, which has no SDR Manager device behind it.
   */
  device_available?: boolean
  /** Why it is unavailable, in the operator's terms. Empty when it is available. */
  unavailable_reason?: string
}

export type SdrRadioInput = Omit<SdrRadioRecord, 'id' | 'created_at'>

export interface SdrRadioStatus {
  connected: boolean
  [key: string]: unknown
}

/**
 * Fired on `document` after any radio is added, edited or deleted, so every
 * list of radios re-reads them.
 */
export const RADIOS_CHANGED_EVENT = 'sdr:radios-changed'

const RADIOS_BASE = '/api/sdr/radios'

export async function listRadios(): Promise<SdrRadioRecord[]> {
  const response = await fetch(RADIOS_BASE)
  if (!response.ok) return []
  return (await response.json()) as SdrRadioRecord[]
}

export async function createRadio(input: SdrRadioInput): Promise<SdrRadioRecord | null> {
  const response = await fetch(RADIOS_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) return null
  notifySettingsChanged()
  return (await response.json()) as SdrRadioRecord
}

export async function updateRadio(
  radioId: number,
  input: SdrRadioInput,
): Promise<SdrRadioRecord | null> {
  const response = await fetch(`${RADIOS_BASE}/${radioId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) return null
  notifySettingsChanged()
  return (await response.json()) as SdrRadioRecord
}

export async function deleteRadio(radioId: number): Promise<boolean> {
  const response = await fetch(`${RADIOS_BASE}/${radioId}`, { method: 'DELETE' })
  if (response.ok) notifySettingsChanged()
  return response.ok
}

export async function getRadioStatus(radioId: number): Promise<SdrRadioStatus | null> {
  try {
    const response = await fetch(`/api/sdr/status/${radioId}`)
    if (!response.ok) return null
    return (await response.json()) as SdrRadioStatus
  } catch {
    return null
  }
}
