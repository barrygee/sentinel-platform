import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { describe, expect, it, vi } from 'vitest'
import AppNavBar from './AppNavBar.vue'

const appTitle = vi.hoisted(() => ({ nameBesideLogo: '' }))
vi.mock('@/shell/appTitle', () => ({
  get NAME_BESIDE_LOGO() {
    return appTitle.nameBesideLogo
  },
}))

function mountBar(nameBesideLogo: string) {
  appTitle.nameBesideLogo = nameBesideLogo
  return mount(AppNavBar, { slots: { default: '<button>Menu</button>' } })
}

describe('AppNavBar', () => {
  it("writes the app's own name after the logo", () => {
    const wrapper = mountBar('SPACE')

    expect(wrapper.get('img').attributes('alt')).toBe('SENTINEL')
    expect(wrapper.get('img + span').text()).toBe('SPACE')
  })

  it('shows the logo alone for Sentinel itself', () => {
    const wrapper = mountBar('')

    expect(wrapper.get('img').attributes('alt')).toBe('SENTINEL')
    expect(wrapper.find('span').exists()).toBe(false)
  })

  it('has no accessibility violations with a name', async () => {
    expect(await axe(mountBar('SPACE').element)).toHaveNoViolations()
  })
})
