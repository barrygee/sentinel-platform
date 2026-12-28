import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SidebarUnreadCount from './SidebarUnreadCount.vue'

describe('SidebarUnreadCount', () => {
  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
  ])('shows %i as %s, for the eye only', (count, shown) => {
    const badge = mount(SidebarUnreadCount, { props: { count } })
    expect(badge.text()).toBe(shown)
    expect(badge.attributes('aria-hidden')).toBe('true')
  })
})
