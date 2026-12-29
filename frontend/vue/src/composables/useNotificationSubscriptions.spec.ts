import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useNotificationSubscriptions } from './useNotificationSubscriptions'
import {
  registerNotificationSubscriptionSource,
  resetNotificationRegistryForTests,
} from '@sentinel/shell-api/shell/notificationRegistry'

describe('useNotificationSubscriptions', () => {
  beforeEach(() => {
    resetNotificationRegistryForTests()
  })

  it('lists nothing when no section registered a source', () => {
    const { subscriptions } = useNotificationSubscriptions()
    expect(subscriptions.value).toEqual([])
  })

  it('keys each entry by its source kind, in source order', () => {
    registerNotificationSubscriptionSource({
      kind: 'second',
      order: 20,
      list: () => [{ id: 'b', label: 'B' }],
      turnOff: () => undefined,
    })
    registerNotificationSubscriptionSource({
      kind: 'first',
      order: 10,
      list: () => [{ id: 'a:1', label: 'A' }],
      turnOff: () => undefined,
    })

    const { subscriptions } = useNotificationSubscriptions()

    expect(subscriptions.value).toEqual([
      { key: 'first:a:1', label: 'A' },
      { key: 'second:b', label: 'B' },
    ])
  })

  it('hands each source only its own ids, with colons kept, then refreshes every source', async () => {
    const calls: string[] = []
    registerNotificationSubscriptionSource({
      kind: 'alpha',
      order: 10,
      list: () => [],
      refresh: () => void calls.push('alpha.refresh'),
      turnOff: async (ids) => void calls.push(`alpha.off ${ids.join(',')}`),
    })
    registerNotificationSubscriptionSource({
      kind: 'beta',
      order: 20,
      list: () => [],
      turnOff: (ids) => void calls.push(`beta.off ${ids.join(',')}`),
    })
    const { turnOff } = useNotificationSubscriptions()

    await turnOff(['beta:x', 'alpha:1:civil', 'alpha:2', 'gamma:unknown'])

    expect(calls).toEqual(['alpha.off 1:civil,2', 'beta.off x', 'alpha.refresh'])
  })

  it('does not call a source none of whose entries are turned off', async () => {
    const turnOffSpy = vi.fn()
    registerNotificationSubscriptionSource({
      kind: 'idle',
      order: 10,
      list: () => [],
      turnOff: turnOffSpy,
    })
    const { turnOff } = useNotificationSubscriptions()

    await turnOff(['other:1'])

    expect(turnOffSpy).not.toHaveBeenCalled()
  })

  it('refresh() re-reads a source that is not reactive', () => {
    const entries = [{ id: '1', label: 'One' }]
    registerNotificationSubscriptionSource({
      kind: 'stored',
      order: 10,
      list: () => [...entries],
      turnOff: () => undefined,
    })
    const { subscriptions, refresh } = useNotificationSubscriptions()
    expect(subscriptions.value).toHaveLength(1)

    entries.push({ id: '2', label: 'Two' })
    expect(subscriptions.value).toHaveLength(1)
    refresh()

    expect(subscriptions.value.map((entry) => entry.key)).toEqual(['stored:1', 'stored:2'])
  })
})
