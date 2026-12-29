/**
 * The `receivers` capability — the radios this app has, and the decoders that
 * run on them. Provided by the radio hub's web package (`@sentinel/radio`)
 * wherever the hub runs, so a section with a decoder needs no SDR section; read
 * through `getCapability('receivers')` or `useReceivers()`.
 *
 * Tuning and saved frequencies are the `listening` capability.
 */

/** A background decoder another section runs on a radio: Comms's APRS, Sea's AIS. */
export type RadioDecoderKind = 'aprs' | 'ais'

/**
 * The background decoders. The radio hub runs one bridge per kind,
 * so starting a kind on another radio hands decode over rather than running
 * two.
 */
export interface RadioDecoders {
  /** The radio decoding `kind` right now, or null. Reactive. */
  activeRadioId(kind: RadioDecoderKind): number | null
  /** Re-read which radio decodes `kind` from the backend (it resumes decode on startup). */
  refresh(kind: RadioDecoderKind): Promise<void>
  /** Start `kind` on a radio. False when the radio hub refused. */
  start(kind: RadioDecoderKind, radioId: number): Promise<boolean>
  /** Stop `kind` on a radio. False when the radio hub refused. */
  stop(kind: RadioDecoderKind, radioId: number): Promise<boolean>
}

/** A configured radio, as a picker in another section shows it. */
export interface RadioSummary {
  id: number
  /** The operator's name for it; empty when unnamed. */
  name: string
  enabled: boolean
  /** False when its device has gone away (e.g. an unplugged SDR Manager dongle). */
  available: boolean
  /** The SDR Manager host and device it streams from; null for a plain rtl_tcp radio. */
  sdrManagerHostId?: number | null
  sdrManagerDeviceId?: string | null
  /** Where it answers (`rtl_tcp`). */
  host?: string
  port?: number
  /** Where a plain rtl_tcp radio is, when the operator gave it a position; null otherwise. */
  latitude?: number | null
  longitude?: number | null
}

export interface ReceiversCapability {
  decoders: RadioDecoders
  /** Every configured radio. Rejects when the list cannot be read. */
  listRadios(): Promise<RadioSummary[]>
}
