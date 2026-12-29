import { reactive, readonly } from 'vue'
import { defineStore } from 'pinia'
import { getNamespace, notifySettingsChanged } from '@sentinel/shell-api/services/settingsApi'
import type { RadioDecoderKind } from '@sentinel/shell-api/shell/receiversCapability'

/**
 * Where the browser caches each decoder's radio. It is read before the backend
 * has answered, so a radio in use is locked and muted from the first frame.
 */
const STORAGE_KEYS: Record<RadioDecoderKind, string> = {
  aprs: 'sdrAprsRadioId',
  ais: 'sdrAisRadioId',
}

function readCachedRadioId(kind: RadioDecoderKind): number | null {
  try {
    const radioId = parseInt(localStorage.getItem(STORAGE_KEYS[kind]) || '', 10)
    return Number.isFinite(radioId) ? radioId : null
  } catch {
    return null
  }
}

/**
 * Which radio each background decoder (Comms's APRS, Sea's AIS) runs on.
 *
 * The radio hub does the decoding and saves the radio itself
 * (`sdr.aprs_radio_id`, `sdr.ais_radio_id`), so decoding carries on whatever
 * page is open and after a restart. It runs one bridge per kind: starting a
 * kind on another radio moves it there. This store mirrors that.
 */
export const useBackgroundDecodersStore = defineStore('radioBackgroundDecoders', () => {
  const radioIds = reactive<Record<RadioDecoderKind, number | null>>({
    aprs: readCachedRadioId('aprs'),
    ais: readCachedRadioId('ais'),
  })

  function setRadioId(kind: RadioDecoderKind, radioId: number | null): void {
    radioIds[kind] = radioId
    try {
      if (radioId === null) localStorage.removeItem(STORAGE_KEYS[kind])
      else localStorage.setItem(STORAGE_KEYS[kind], String(radioId))
    } catch {
      // Only the cache is lost; the backend still knows the radio.
    }
  }

  function postDecoderCommand(
    kind: RadioDecoderKind,
    command: 'start' | 'stop',
    radioId: number,
  ): Promise<Response> {
    return fetch(`/api/sdr/${kind}/${command}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ radio_id: radioId }),
    })
  }

  /**
   * Re-reads which radio runs `kind`. The backend resumes decoding when it
   * starts, so its saved setting is right where the browser's cache may not be.
   */
  async function refresh(kind: RadioDecoderKind): Promise<void> {
    const settings = await getNamespace('sdr')
    if (!settings) return
    const savedRadioId = settings[`${kind}_radio_id`]
    const radioId = typeof savedRadioId === 'number' ? savedRadioId : null
    if (radioId !== radioIds[kind]) setRadioId(kind, radioId)
  }

  /** Starts `kind` on a radio. False when the hub refused or can't be reached. */
  async function start(kind: RadioDecoderKind, radioId: number): Promise<boolean> {
    try {
      const response = await postDecoderCommand(kind, 'start', radioId)
      // Only once the hub has accepted it: a failed start must not lock a radio.
      if (response.ok) {
        setRadioId(kind, radioId)
        // The hub saved the radio itself; let the settings file follow.
        notifySettingsChanged()
      }
      return response.ok
    } catch {
      return false
    }
  }

  /** Stops `kind` on a radio. False when the hub refused or can't be reached. */
  async function stop(kind: RadioDecoderKind, radioId: number): Promise<boolean> {
    try {
      const response = await postDecoderCommand(kind, 'stop', radioId)
      if (response.ok) notifySettingsChanged()
      return response.ok
    } catch {
      return false
    } finally {
      // Whatever the answer: the operator asked for it to stop, so the radio
      // must not stay locked.
      setRadioId(kind, null)
    }
  }

  return { radioIds: readonly(radioIds), refresh, start, stop }
})
