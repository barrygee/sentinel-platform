import { describe, it, expect, afterEach } from 'vitest'
import { useListening } from './useListening'
import { provideFakeListening } from '../testing/fakeRadio'

let withdraw: (() => void) | null = null
afterEach(() => {
  withdraw?.()
  withdraw = null
})

describe('shell/useListening', () => {
  it('reports none, and not connected, while no section provides one', () => {
    const { listening, available, connected } = useListening()
    expect(listening.value).toBeUndefined()
    expect(available.value).toBe(false)
    expect(connected.value).toBe(false)
  })

  it('exposes the provided radio and follows its connection state', () => {
    const fake = provideFakeListening({ connected: false })
    withdraw = fake.withdraw
    const { listening, available, connected } = useListening()

    expect(available.value).toBe(true)
    expect(listening.value?.tune).toBe(fake.tune)
    expect(connected.value).toBe(false)

    fake.state.connected = true
    expect(connected.value).toBe(true)
  })

  it('follows a provider that arrives after the composable was set up', () => {
    const { available, connected } = useListening()
    expect(available.value).toBe(false)

    const fake = provideFakeListening({ connected: true })
    withdraw = fake.withdraw

    expect(available.value).toBe(true)
    expect(connected.value).toBe(true)
  })
})
