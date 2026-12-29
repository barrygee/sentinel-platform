import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { axe } from 'jest-axe'
import MapSidebar from './MapSidebar.vue'
import { useNotificationsStore } from '@sentinel/shell-api/stores/notifications'
import { shownSidebarPane } from '@sentinel/shell-api/composables/shownSidebarPane'
import {
  registerSidebarFilterSubTabs,
  registerSidebarSectionTab,
} from '@sentinel/shell-api/shell/sidebarRegistry'
import { standInFilterSubTabs } from '@/test/standInSections'

// MapSidebar shows whatever the sections registered: stand-ins for two sections'
// sub-tabs and Space's PASSES tab. SDR registers nothing, like the real app.
const airSubTabs = standInFilterSubTabs()
const commsSubTabs = standInFilterSubTabs()
registerSidebarFilterSubTabs('air', airSubTabs)
registerSidebarFilterSubTabs('comms', commsSubTabs)
registerSidebarSectionTab({
  id: 'passes',
  label: 'PASSES',
  sectionId: 'space',
  icon: { template: '<svg aria-hidden="true" />' },
})

const TAB_MAP_KEY = 'sentinel_sidebar_tab_by_domain'
const OPEN_KEY = 'sentinel_sidebar_open'

function mountSidebar(props: Record<string, unknown> = {}) {
  return mount(MapSidebar, {
    props,
    global: { stubs: { NotificationsPanel: true, TrackingPanel: true } },
  })
}

function setPath(path: string): void {
  window.history.pushState({}, '', path)
}

// Exposed surface of the component (defineExpose).
interface SidebarVm {
  switchTab: (tab: string) => void
  openRadioTab: () => void
  closeRadioTab: () => void
  show: () => void
  hide: () => void
  toggle: () => void
  open: boolean
  activeTab: string
}

enableAutoUnmount(afterEach)

describe('MapSidebar', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    airSubTabs.chosen.value = null
    commsSubTabs.chosen.value = null
    setPath('/air/')
  })
  afterEach(() => {
    setPath('/')
  })

  describe('rail and panes', () => {
    it('renders the base tabs in the rail', () => {
      const wrapper = mountSidebar()
      const tabIds = wrapper.findAll('.msb-rail-btn').map((node) => node.attributes('data-tab'))
      expect(tabIds).toEqual(['search', 'alerts', 'tracking', 'passes'])
    })

    it('shows a section-only tab on its own section and hides it elsewhere', async () => {
      const wrapper = mountSidebar()
      const passes = () => wrapper.find('.msb-rail-btn[data-tab="passes"]').element as HTMLElement
      expect(passes().style.display).toBe('none')

      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'space', prev: 'air' } }),
      )
      await flushPromises()
      expect(passes().style.display).toBe('')

      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'sea', prev: 'space' } }),
      )
      await flushPromises()
      expect(passes().style.display).toBe('none')
    })

    it('hides the rail and shows only the radio pane when hideTabs is set', () => {
      const wrapper = mountSidebar({ hideTabs: true })
      expect(wrapper.find('#map-sidebar-rail').exists()).toBe(false)
      expect(wrapper.find('#msb-pane-radio').classes()).toContain('msb-pane-active')
      expect(wrapper.find('#msb-pane-search').exists()).toBe(false)
    })

    it('renders the mobile close button by default', () => {
      const wrapper = mountSidebar()
      expect(wrapper.find('.msb-mobile-close').exists()).toBe(true)
    })

    it('omits the mobile close button when hideTabs is set (SDR section)', () => {
      const wrapper = mountSidebar({ hideTabs: true })
      expect(wrapper.find('.msb-mobile-close').exists()).toBe(false)
    })

    it('renders rail tabs with the right rail’s plain button look (no bordered accent bar)', async () => {
      const wrapper = mountSidebar()
      const searchTab = wrapper.find('.msb-rail-btn[data-tab="search"]')
      expect(searchTab.classes()).not.toContain('ba-btn--bordered')
      // Colour-only state transition, matching the right rail's buttons.
      expect(
        (searchTab.element as HTMLElement).style.getPropertyValue('--ba-rail-transition'),
      ).toBe('color 0.15s ease')
      // Active means "accent icon only": the active class appears, the bordered
      // accent-bar treatment does not.
      await searchTab.trigger('click')
      expect(searchTab.classes()).toContain('ba-btn--active')
      expect(searchTab.classes()).not.toContain('ba-btn--bordered')
    })

    it('pulses the alerts tab when there are unread notifications', () => {
      useNotificationsStore().unreadCount = 3
      const wrapper = mountSidebar()
      const alertsBtn = wrapper.find('.msb-rail-btn[data-tab="alerts"]')
      expect(alertsBtn.classes()).toContain('msb-rail-btn-pulse')
    })
  })

  describe('tab switching', () => {
    it('opens the panel and activates the clicked tab', async () => {
      const wrapper = mountSidebar()
      const vm = wrapper.vm as unknown as SidebarVm
      const events: string[] = []
      document.addEventListener('msb-tab-switch', (event) =>
        events.push((event as CustomEvent<string>).detail),
      )

      await wrapper.find('.msb-rail-btn[data-tab="tracking"]').trigger('click')
      expect(vm.open).toBe(true)
      expect(vm.activeTab).toBe('tracking')
      expect(events).toContain('tracking')
      expect(sessionStorage.getItem(OPEN_KEY)).toBe('1')
    })

    it('exposes the disclosure state of each rail tab via aria-expanded/aria-controls', async () => {
      const wrapper = mountSidebar()
      const trackingBtn = wrapper.find('.msb-rail-btn[data-tab="tracking"]')
      // Collapsed: the panel is closed, so the tab is not expanded.
      expect(trackingBtn.attributes('aria-expanded')).toBe('false')
      expect(trackingBtn.attributes('aria-controls')).toBe('msb-pane-tracking')

      await trackingBtn.trigger('click')
      expect(trackingBtn.attributes('aria-expanded')).toBe('true')
      // Sibling tabs stay collapsed.
      expect(wrapper.find('.msb-rail-btn[data-tab="search"]').attributes('aria-expanded')).toBe(
        'false',
      )
    })

    it('opens the notifications panel only for the alerts tab', async () => {
      const wrapper = mountSidebar()
      const notifStore = useNotificationsStore()
      const openSpy = vi.spyOn(notifStore, 'openPanel')
      const closeSpy = vi.spyOn(notifStore, 'closePanel')

      await wrapper.find('.msb-rail-btn[data-tab="alerts"]').trigger('click')
      expect(openSpy).toHaveBeenCalledOnce()

      await wrapper.find('.msb-rail-btn[data-tab="search"]').trigger('click')
      expect(closeSpy).toHaveBeenCalled()
    })

    it('persists a non-default tab and removes the entry for the default search tab', async () => {
      const wrapper = mountSidebar()
      await wrapper.find('.msb-rail-btn[data-tab="tracking"]').trigger('click')
      expect(JSON.parse(localStorage.getItem(TAB_MAP_KEY)!)).toEqual({ air: 'tracking' })

      await wrapper.find('.msb-rail-btn[data-tab="search"]').trigger('click')
      expect(JSON.parse(localStorage.getItem(TAB_MAP_KEY)!)).toEqual({})
    })
  })

  describe('exposed open/close API', () => {
    it('toggle flips the open state and persists it', () => {
      const wrapper = mountSidebar()
      const vm = wrapper.vm as unknown as SidebarVm
      expect(vm.open).toBe(false)
      vm.toggle()
      expect(vm.open).toBe(true)
      expect(sessionStorage.getItem(OPEN_KEY)).toBe('1')
      vm.toggle()
      expect(vm.open).toBe(false)
      expect(sessionStorage.getItem(OPEN_KEY)).toBeNull()
    })

    it('show dispatches the sidebar-state event', () => {
      const wrapper = mountSidebar()
      const states: boolean[] = []
      document.addEventListener('sentinel:sidebar-state', (event) =>
        states.push((event as CustomEvent<{ open: boolean }>).detail.open),
      )
      ;(wrapper.vm as unknown as SidebarVm).show()
      expect(states).toContain(true)
    })

    it('does not persist the transient radio tab', () => {
      const wrapper = mountSidebar()
      ;(wrapper.vm as unknown as SidebarVm).openRadioTab()
      expect(wrapper.vm.activeTab).toBe('radio')
      // 'radio' must never be written to the per-domain tab memory.
      expect(localStorage.getItem(TAB_MAP_KEY)).toBeNull()
    })

    it('closeRadioTab restores the panel open when it was open before radio', () => {
      const wrapper = mountSidebar()
      const vm = wrapper.vm as unknown as SidebarVm
      vm.show() // panel open before entering radio
      vm.openRadioTab()
      vm.closeRadioTab()
      expect(vm.open).toBe(true)
    })

    it('closeRadioTab hides the panel when it was closed before radio', () => {
      const wrapper = mountSidebar()
      const vm = wrapper.vm as unknown as SidebarVm
      // panel starts closed
      vm.openRadioTab()
      vm.closeRadioTab()
      expect(vm.open).toBe(false)
    })
  })

  describe('tab restoration on mount', () => {
    it('restores a domain-specific tab from localStorage', () => {
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ space: 'passes' }))
      setPath('/space/')
      const wrapper = mountSidebar()
      expect(wrapper.vm.activeTab).toBe('passes')
    })

    it('falls back to search for an unknown saved tab', () => {
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ air: 'bogus' }))
      const wrapper = mountSidebar()
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('falls back to search when a domain-specific tab is restored under the wrong domain', () => {
      // 'passes' belongs to space; restoring it under air is rejected.
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ air: 'passes' }))
      const wrapper = mountSidebar()
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('falls back to search for the removed REPLAY tab id an older build stored', () => {
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ air: 'playback' }))
      const wrapper = mountSidebar()
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('treats the root path as having no active domain', () => {
      setPath('/')
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ '': 'tracking' }))
      const wrapper = mountSidebar()
      // Domain '' has no real section; a stored tab under it is still honoured.
      expect(wrapper.vm.activeTab).toBe('tracking')
    })

    it('restores the open state from sessionStorage', () => {
      sessionStorage.setItem(OPEN_KEY, '1')
      const wrapper = mountSidebar()
      expect(wrapper.vm.open).toBe(true)
    })

    it('ignores a malformed tab map', () => {
      localStorage.setItem(TAB_MAP_KEY, '[1,2,3]') // not an object
      const wrapper = mountSidebar()
      expect(wrapper.vm.activeTab).toBe('search')
    })
  })

  describe('reactivity and events', () => {
    it('responds to the SDR open and toggle panel events', async () => {
      const wrapper = mountSidebar()
      document.dispatchEvent(new CustomEvent('sentinel:sdr-open-panel'))
      await flushPromises()
      expect(wrapper.vm.open).toBe(true)

      document.dispatchEvent(new CustomEvent('sentinel:sdr-toggle-panel'))
      await flushPromises()
      expect(wrapper.vm.open).toBe(false)
    })

    it('opens the search tab on an airport-open event', async () => {
      const wrapper = mountSidebar()
      document.dispatchEvent(new CustomEvent('air-open-airport'))
      await flushPromises()
      expect(wrapper.vm.open).toBe(true)
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('opens the search tab on a military-base-open event', async () => {
      const wrapper = mountSidebar()
      expect(wrapper.vm.open).toBe(false)
      document.dispatchEvent(new CustomEvent('air-open-military-base'))
      await flushPromises()
      expect(wrapper.vm.open).toBe(true)
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('opens the search tab on an aircraft-open event', async () => {
      const wrapper = mountSidebar()
      document.dispatchEvent(new CustomEvent('air-open-aircraft'))
      await flushPromises()
      expect(wrapper.vm.open).toBe(true)
      expect(wrapper.vm.activeTab).toBe('search')
    })

    it('restores the entering domain tab on a domain-changed event', async () => {
      localStorage.setItem(TAB_MAP_KEY, JSON.stringify({ space: 'passes' }))
      const wrapper = mountSidebar()
      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'space', prev: 'air' } }),
      )
      await flushPromises()
      expect(wrapper.vm.activeTab).toBe('passes')
    })

    it('leaves the active tab untouched when switching into the SDR domain', async () => {
      const wrapper = mountSidebar()
      ;(wrapper.vm as unknown as SidebarVm).switchTab('tracking')
      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'sdr', prev: 'air' } }),
      )
      await flushPromises()
      expect(wrapper.vm.activeTab).toBe('tracking')
    })
  })

  it('tolerates storage failures on read and write', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    const wrapper = mountSidebar()
    const vm = wrapper.vm as unknown as SidebarVm
    expect(vm.activeTab).toBe('search')
    expect(vm.open).toBe(false)
    expect(() => vm.switchTab('tracking')).not.toThrow()
  })

  describe('FILTER category sub-tabs', () => {
    async function openFilter(wrapper: ReturnType<typeof mountSidebar>) {
      await wrapper.find('.msb-rail-btn[data-tab="search"]').trigger('click')
    }

    it('renders the FILTER tab (funnel) label', () => {
      const wrapper = mountSidebar()
      const btn = wrapper.find('.msb-rail-btn[data-tab="search"]')
      expect(btn.attributes('data-tooltip')).toBe('FILTER')
      expect(btn.attributes('aria-label')).toBe('FILTER')
    })

    const subTab = (wrapper: ReturnType<typeof mountSidebar>, id: string) =>
      wrapper.find(`.msb-rail-subbtn[data-filter-cat="${id}"]`)
    const subTabIds = (wrapper: ReturnType<typeof mountSidebar>) =>
      wrapper.findAll('.msb-rail-subbtn').map((button) => button.attributes('data-filter-cat'))

    it("shows the section's sub-tabs only while the FILTER tab is open", async () => {
      const wrapper = mountSidebar()
      expect(subTabIds(wrapper)).toEqual([])
      await openFilter(wrapper)
      expect(subTabIds(wrapper)).toEqual(['list', 'map', 'off'])
      expect(subTab(wrapper, 'list').attributes('data-tooltip')).toBe('LIST')
      expect(subTab(wrapper, 'list').attributes('disabled')).toBeUndefined()
      expect(subTab(wrapper, 'off').attributes('disabled')).toBeDefined()
    })

    it('selecting a sub-tab tells the section, lights it alone, and keeps the panel open', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      await subTab(wrapper, 'list').trigger('click')

      expect(airSubTabs.chosen.value).toBe('list')
      expect(commsSubTabs.chosen.value).toBeNull()
      expect((wrapper.vm as unknown as SidebarVm).open).toBe(true)
      const lit = wrapper.findAll('.msb-rail-subbtn.msb-rail-btn-active')
      expect(lit.map((button) => button.attributes('data-filter-cat'))).toEqual(['list'])
      expect(subTab(wrapper, 'list').attributes('aria-pressed')).toBe('true')
      expect(subTab(wrapper, 'map').attributes('aria-pressed')).toBe('false')
    })

    it('selecting a sub-tab re-announces the FILTER tab, so the section list refreshes', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      const announced: string[] = []
      const record = (event: Event) => announced.push((event as CustomEvent<string>).detail)
      document.addEventListener('msb-tab-switch', record)
      try {
        await subTab(wrapper, 'list').trigger('click')
      } finally {
        document.removeEventListener('msb-tab-switch', record)
      }
      expect(announced).toEqual(['search'])
    })

    it('draws a nested sub-tab as part of its parent, as the section adds and removes it', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      expect(subTab(wrapper, 'list').classes()).not.toContain('msb-rail-subbtn-nested')
      await subTab(wrapper, 'list').trigger('click')
      expect(subTabIds(wrapper)).toEqual(['list', 'list:nested', 'map', 'off'])
      expect(subTab(wrapper, 'list:nested').classes()).toContain('msb-rail-subbtn-nested')
      await subTab(wrapper, 'map').trigger('click')
      expect(subTabIds(wrapper)).toEqual(['list', 'map', 'off'])
    })

    it('styles the sub-tabs like the right rail’s accordion sub-buttons', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      const button = subTab(wrapper, 'list')
      expect(button.classes()).not.toContain('ba-btn--bordered')
      const buttonStyle = (button.element as HTMLElement).style
      // The rail's own ground, until selected (.msb-rail-btn-active sets --msb-btn-bg)…
      expect(buttonStyle.getPropertyValue('--ba-rail-bg')).toBe('var(--msb-btn-bg, none)')
      expect(buttonStyle.getPropertyValue('--ba-rail-hover-bg')).toBe('')
      expect(buttonStyle.getPropertyValue('--ba-rail-transition')).toBe('color 0.15s ease')
      // …at the rail's default 40px button height (no per-site height override).
      expect(buttonStyle.getPropertyValue('--ba-rail-height')).toBe('')
    })

    it('shows no panel beside the rail for a sub-tab without a pane, until another is chosen', async () => {
      const wrapper = mountSidebar()
      const state = () => ({
        panel: !wrapper.get('#map-sidebar').classes().includes('msb-hidden'),
        body: document.body.hasAttribute('data-sidebar-open'),
        rail: document.body.hasAttribute('data-sidebar-rail-open'),
        subTabs: subTabIds(wrapper).length > 0,
      })
      const choose = (selector: string) => wrapper.get(selector).trigger('click')
      await openFilter(wrapper)
      expect(shownSidebarPane.value).toBe('search')

      await choose('[data-filter-cat="map"]')
      expect(state()).toEqual({ panel: false, body: false, rail: true, subTabs: true })
      expect(shownSidebarPane.value).toBeNull()

      // The other tabs still have theirs.
      await choose('[data-tab="alerts"]')
      expect(state()).toEqual({ panel: true, body: true, rail: true, subTabs: false })
      expect(shownSidebarPane.value).toBe('alerts')

      await choose('[data-tab="search"]')
      await choose('[data-filter-cat="list"]')
      expect(state()).toEqual({ panel: true, body: true, rail: true, subTabs: true })
      await choose('[data-tab="search"]')
      expect(state()).toEqual({ panel: false, body: false, rail: false, subTabs: false })
      expect(shownSidebarPane.value).toBeNull()
    })

    it('clicking the open FILTER tab again closes the drawer and hides the sub-tabs', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      expect(wrapper.findAll('.msb-rail-subbtn').length).toBeGreaterThan(0)
      await wrapper.find('.msb-rail-btn[data-tab="search"]').trigger('click') // toggle closed
      expect((wrapper.vm as unknown as SidebarVm).open).toBe(false)
      expect(wrapper.findAll('.msb-rail-subbtn')).toHaveLength(0)
    })

    it('swaps to the sub-tabs of the section switched to', async () => {
      const wrapper = mountSidebar()
      await openFilter(wrapper)
      setPath('/comms/')
      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'comms', prev: 'air' } }),
      )
      await flushPromises()
      await subTab(wrapper, 'list').trigger('click')
      expect(commsSubTabs.chosen.value).toBe('list')
      expect(airSubTabs.chosen.value).toBeNull()
    })

    it('shows no sub-tabs on a domain that has none', async () => {
      setPath('/sdr/')
      const wrapper = mountSidebar()
      document.dispatchEvent(
        new CustomEvent('sentinel:domain-changed', { detail: { domain: 'sdr', prev: 'air' } }),
      )
      await openFilter(wrapper)
      expect(wrapper.findAll('.msb-rail-subbtn')).toHaveLength(0)
    })
  })

  it('has no accessibility violations', async () => {
    const wrapper = mountSidebar()
    expect(
      await axe(wrapper.html(), { rules: { region: { enabled: false } } }),
    ).toHaveNoViolations()
  })
})
