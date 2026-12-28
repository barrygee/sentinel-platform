import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import PinIcon from './PinIcon.vue'

describe('PinIcon', () => {
  it('draws in the text colour, hidden from assistive tech', () => {
    const icon = mount(PinIcon).get('svg')
    expect(icon.attributes()).toMatchObject({
      'aria-hidden': 'true',
      width: '14',
      height: '14',
    })
    expect(icon.get('path').attributes('stroke')).toBe('currentColor')
  })

  it('renders at the size it is given', () => {
    const icon = mount(PinIcon, { props: { size: 20 } }).get('svg')
    expect(icon.attributes()).toMatchObject({ width: '20', height: '20' })
  })

  it('is crossed out by one more line', () => {
    const lineCount = (isCrossedOut: boolean) =>
      mount(PinIcon, { props: { isCrossedOut } }).findAll('path').length
    expect(lineCount(true)).toBe(lineCount(false) + 1)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mount(PinIcon).element)).toHaveNoViolations()
  })
})
