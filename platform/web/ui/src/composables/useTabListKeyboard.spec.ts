import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTabListKeyboard } from './useTabListKeyboard'

/** Moving between tabs by keyboard. What matters: the tab landed on is shown and focused, and it wraps round. */

function tabList(tabCount = 3) {
  const list = document.createElement('div')
  list.setAttribute('role', 'tablist')
  const select = vi.fn()
  const { onTabKeydown } = useTabListKeyboard({ tabCount: () => tabCount, select })
  const tabs = Array.from({ length: tabCount }, (_unused, index) => {
    const tab = document.createElement('button')
    tab.setAttribute('role', 'tab')
    tab.addEventListener('keydown', (event) => onTabKeydown(event, index))
    list.append(tab)
    return tab
  })
  document.body.append(list)
  function press(key: string, index: number): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, cancelable: true })
    tabs[index]!.dispatchEvent(event)
    return event
  }
  return { tabs, select, press }
}

describe('useTabListKeyboard', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it.each([
    ['ArrowRight', 0, 1],
    ['ArrowRight', 2, 0],
    ['ArrowLeft', 1, 0],
    ['ArrowLeft', 0, 2],
    ['Home', 2, 0],
    ['End', 0, 2],
  ])('%s on tab %i shows and focuses tab %i', (key, from, to) => {
    const { tabs, select, press } = tabList()
    expect(press(key, from).defaultPrevented).toBe(true)
    expect(select).toHaveBeenCalledExactlyOnceWith(to)
    expect(document.activeElement).toBe(tabs[to])
  })

  it('leaves other keys alone', () => {
    const { select, press } = tabList()
    expect(press('Enter', 0).defaultPrevented).toBe(false)
    expect(select).not.toHaveBeenCalled()
  })
})
