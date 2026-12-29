import { getActivePinia } from 'pinia'
import { provideCapability } from '@sentinel/shell-api/shell/capabilities'
import { assertHostPinia, type ShellContext } from '@sentinel/shell-api/shell/shellContext'
import { createReceiversCapability } from './receiversCapability'
import { registerRadioSettings } from './settings'

/**
 * The radio hub's `./register` entry: the shell calls it once at boot,
 * statically in dev and tests and through Module Federation in the built app.
 *
 * It adds the Radios card to Settings › SDR and provides the `receivers`
 * capability. It registers no map section.
 */
export default function register(shell: ShellContext): void {
  assertHostPinia(shell, getActivePinia(), 'radio')
  registerRadioSettings()
  provideCapability('receivers', createReceiversCapability())
}
