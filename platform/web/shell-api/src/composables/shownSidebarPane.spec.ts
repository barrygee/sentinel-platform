import { describe, expect, it } from 'vitest'
import { shownSidebarPane } from './shownSidebarPane'

describe('shownSidebarPane', () => {
  it('is no pane until the sidebar says one is on screen', () => {
    expect(shownSidebarPane.value).toBeNull()
  })
})
