import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import KeyIcon from './KeyIcon.vue'

describe('KeyIcon', () => {
  it('draws in the text colour, hidden from assistive tech', () => {
    const icon = mount(KeyIcon).get('svg')
    expect(icon.attributes()).toMatchObject({ 'aria-hidden': 'true', width: '14', height: '14' })
    expect(icon.findAll('[stroke="currentColor"]')).toHaveLength(1)
  })

  it('renders at the size it is given', () => {
    const icon = mount(KeyIcon, { props: { size: 20 } }).get('svg')
    expect(icon.attributes()).toMatchObject({ width: '20', height: '20', viewBox: '0 0 14 14' })
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mount(KeyIcon).element)).toHaveNoViolations()
  })
})
