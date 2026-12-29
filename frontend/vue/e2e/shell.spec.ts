import { test, expect } from '@playwright/test'
import { waitForShellHydration } from './support/hydrationGate'
import { installDefaultMocks, installUnavailableSections } from './support/mockApi'
import { clearPersistedState } from './support/seedStore'

/**
 * App shell tests: routing, navigation, document titles, focus management,
 * and ARIA live regions. The sections are the shell's stand-ins for ones it
 * cannot load, so what is tested is the shell's part alone.
 */

test.describe('App shell', () => {
  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await installUnavailableSections(page)
  })

  test('root path redirects to /air/', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)
    await expect(page).toHaveURL(/\/air\//)
  })

  test('unknown path redirects to /air/ via catch-all', async ({ page }) => {
    await page.goto('/does-not-exist/foo/')
    await waitForShellHydration(page)
    await expect(page).toHaveURL(/\/air\//)
  })

  test('domain navigation links route to correct paths', async ({ page }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)

    const domainNav = page.getByRole('navigation', { name: /domains/i })

    for (const { linkName, expectedPath } of [
      { linkName: /space/i, expectedPath: /\/space\// },
      { linkName: /sea/i, expectedPath: /\/sea\// },
      { linkName: /comms/i, expectedPath: /\/comms\// },
      { linkName: /sdr/i, expectedPath: /\/sdr\// },
      { linkName: /air/i, expectedPath: /\/air\// },
    ]) {
      await domainNav.getByRole('link', { name: linkName }).click()
      await expect(page).toHaveURL(expectedPath)
    }
  })

  test('active nav link has aria-current="page"', async ({ page }) => {
    await page.goto('/space/')
    await waitForShellHydration(page)

    const domainNav = page.getByRole('navigation', { name: /domains/i })
    // RouterLink adds aria-current="page" on the active link
    await expect(domainNav.getByRole('link', { name: /space/i })).toHaveAttribute(
      'aria-current',
      'page',
    )
    // Other links must NOT have aria-current
    await expect(domainNav.getByRole('link', { name: /air/i })).not.toHaveAttribute('aria-current')
  })

  test('document title reflects the current domain route', async ({ page }) => {
    const cases: Array<{ path: string; titlePattern: RegExp }> = [
      { path: '/air/', titlePattern: /air/i },
      { path: '/space/', titlePattern: /space/i },
      { path: '/sea/', titlePattern: /sea/i },
      { path: '/comms/', titlePattern: /comms/i },
      { path: '/sdr/', titlePattern: /sdr/i },
    ]

    for (const { path, titlePattern } of cases) {
      await page.goto(path)
      await waitForShellHydration(page)
      await expect(page).toHaveTitle(titlePattern)
    }
  })

  test('in-app navigation moves focus to main#main landmark', async ({ page }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)

    await page
      .getByRole('navigation', { name: /domains/i })
      .getByRole('link', { name: /space/i })
      .click()

    await expect(page).toHaveURL(/\/space\//)
    await expect(page.locator('main#main')).toBeFocused()
  })

  test('skip link is the first focusable element and targets #main', async ({ page }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)
    await page.keyboard.press('Tab')

    const skipLink = page.locator('a.skip-link')
    await expect(skipLink).toBeFocused()
    await expect(skipLink).toHaveAttribute('href', '#main')
  })

  test('ARIA live regions (role=status and role=alert) are present in the DOM', async ({
    page,
  }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)

    // These regions are always mounted — they start empty but must exist for
    // screen readers to register them before any announcement fires.
    //
    // `.first()`: the shell and its features may each mount one, and one is enough.
    await expect(page.locator('[role="status"][aria-live="polite"]').first()).toBeAttached()
    await expect(page.locator('[role="alert"][aria-live="assertive"]').first()).toBeAttached()
  })
})

test('says why when no section is installed, with Settings still in reach', async ({ page }) => {
  await clearPersistedState(page)
  await installDefaultMocks(page)
  await page.goto('/')
  await waitForShellHydration(page)

  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('main#main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: /domains/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^settings$/i })).toBeVisible()
})
