import { describe, it, expect, afterEach } from 'vitest'
import { useReceivers } from './useReceivers'
import { provideFakeReceivers } from '../testing/fakeRadio'

let withdraw: (() => void) | null = null
afterEach(() => {
  withdraw?.()
  withdraw = null
})

describe('shell/useReceivers', () => {
  it('has none in an app without the radio hub', () => {
    const { receivers, available } = useReceivers()

    expect(receivers.value).toBeUndefined()
    expect(available.value).toBe(false)
  })

  it('follows a hub that arrives, and goes, after the composable was set up', () => {
    const { receivers, available } = useReceivers()
    expect(available.value).toBe(false)

    const fake = provideFakeReceivers({ activeDecoders: { ais: 4 } })
    withdraw = fake.withdraw

    expect(available.value).toBe(true)
    expect(receivers.value?.decoders.activeRadioId('ais')).toBe(4)

    fake.withdraw()
    expect(available.value).toBe(false)
  })
})
