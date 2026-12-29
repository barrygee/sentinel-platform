/**
 * Extra files for Settings › App Settings › Export All Configuration.
 *
 * Export All always writes core's own file, the settings. Whatever another part
 * keeps outside them is registered here by that part's remote (the SDR
 * section's frequencies and band plan, this machine's SDR Manager config), so
 * Export All includes it exactly when that part is deployed, without the shell
 * importing the remote.
 */

/** One extra file Export All writes. */
export interface ConfigExport {
  /** The file name written, e.g. `sdr-manager-local-config.json`. */
  filename: string
  /**
   * Reads the configuration to write (serialised as indented JSON). Rejects
   * with an `Error` whose message says, in a few words, why the file can't be
   * exported now (e.g. "sign in to this machine’s SDR Manager first"): Export
   * All then skips the file and shows that reason instead of failing the rest.
   */
  read: () => Promise<unknown>
}

const configExports: ConfigExport[] = []

/** Registers an extra file. File names must be unique. */
export function registerConfigExport(entry: ConfigExport): void {
  if (configExports.some((existing) => existing.filename === entry.filename)) {
    throw new Error(`Config export "${entry.filename}" is already registered`)
  }
  configExports.push(entry)
}

/** Every registered extra file, in registration order. */
export function getConfigExports(): readonly ConfigExport[] {
  return [...configExports]
}

/** Empties the registry, so each spec starts with no extra files. */
export function resetConfigExportsForTests(): void {
  configExports.length = 0
}
