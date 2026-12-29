import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** `appTitle.ts` as it is in an app whose manifest has this title. */
async function loadFor(appTitle: string) {
  vi.doMock('virtual:sentinel-app-title', () => ({ appTitle }))
  return import('./appTitle')
}

describe('shell/appTitle', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.doUnmock('virtual:sentinel-app-title')
  })

  it.each([
    ['Sentinel', ''],
    ['Sentinel Space', 'SPACE'],
    ['Sentinel Night Watch', 'NIGHT WATCH'],
    // Not "Sentinel something": the logo does not already say part of it.
    ['Sentinels', 'SENTINELS'],
    ['Harbour Watch', 'HARBOUR WATCH'],
  ])('for %j, writes %j beside the logo', async (title, expected) => {
    expect((await loadFor(title)).NAME_BESIDE_LOGO).toBe(expected)
  })

  it("titles a view with the app's name first", async () => {
    const { pageTitle } = await loadFor('Sentinel Space')

    expect(pageTitle('SETTINGS')).toBe('SENTINEL SPACE — SETTINGS')
  })

  it("is just the app's name for a page without a view name", async () => {
    const { pageTitle } = await loadFor('Sentinel Space')

    expect(pageTitle()).toBe('SENTINEL SPACE')
    expect(pageTitle('')).toBe('SENTINEL SPACE')
  })

  it('is called Sentinel when no app mounts the platform', async () => {
    const { pageTitle } = await import('./appTitle')

    expect(pageTitle()).toBe('SENTINEL')
  })
})
