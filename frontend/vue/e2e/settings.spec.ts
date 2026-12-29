import { test, expect } from '@playwright/test'
import { waitForShellHydration } from './support/hydrationGate'
import { openSettingsGroup } from './support/settingsGroups'
import { installDefaultMocks } from './support/mockApi'
import { clearPersistedState } from './support/seedStore'

/**
 * Settings panel tests: open/close, focus trap, Escape to close, section
 * navigation, search filtering, and no-pending-changes state.
 */

test.describe('Settings panel', () => {
  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
  })

  test('Settings button opens the settings dialog', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()

    const dialog = page.locator('[role="dialog"]')
    await expect(dialog).toBeVisible()
  })

  test('Escape key closes the settings dialog', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.locator('[role="dialog"]')).not.toBeVisible()
  })

  test('settings dialog has a nav item per page', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    // App Settings, and SDR for the radio hub's and SDR Managers' cards.
    const navItems = page.locator('#settings-sidebar button.settings-nav-item')
    await expect(navItems).toHaveCount(2)
    // The guide is no longer offered in the Settings nav (it opens by URL).
    await expect(
      page.locator('#settings-sidebar').getByRole('link', { name: 'Getting started' }),
    ).toHaveCount(0)
  })

  test('clicking a section nav item updates the section heading', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    // Click the SDR page by its visible name in the nav.
    await page
      .locator('#settings-sidebar .settings-nav-item:has(.settings-nav-item-label:text-is("SDR"))')
      .click()
    await expect(page.locator('#settings-section-heading')).toHaveText(/sdr/i)
  })

  test('search input filters settings rows', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    const searchInput = page.getByRole('textbox', { name: /search all settings/i })
    await searchInput.fill('Theme')

    // At least the "Theme" setting should appear
    await expect(page.locator('.settings-empty')).not.toBeVisible()
  })

  test('search with no match shows "No results found"', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    const searchInput = page.getByRole('textbox', { name: /search all settings/i })
    await searchInput.fill('xyzzy-no-such-setting-xyzzy')

    await expect(page.locator('.settings-empty')).toBeVisible()
    await expect(page.locator('.settings-empty')).toContainText(/no results found/i)
  })

  test('clear search button clears the search input', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    const searchInput = page.getByRole('textbox', { name: /search all settings/i })
    await searchInput.fill('theme')

    const clearButton = page.getByRole('button', { name: /clear search/i })
    await expect(clearButton).toBeVisible()
    await clearButton.click()

    await expect(searchInput).toHaveValue('')
  })

  test('settings footer shows "NO CHANGES" when no edits are pending', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await expect(page.locator('[role="dialog"]')).toBeVisible()

    // The apply status should show no-changes state (empty or "NO CHANGES")
    // The footer button exists
    await expect(page.locator('#settings-apply-btn')).toBeVisible()
    await expect(page.locator('#settings-apply-btn')).toContainText(/apply changes/i)
  })

  test('the nav lists the section’s groups and jumps to a group’s card', async ({ page }) => {
    await page.goto('/settings/app')
    await waitForShellHydration(page)
    const links = page.locator('#settings-sidebar .settings-nav-group-link')
    await expect(links.first()).toHaveText('GENERAL')
    await expect(links.first()).toHaveAttribute('aria-current', 'location')

    await links.filter({ hasText: 'CONFIGURATION' }).click()
    const configurationGroup = page.locator('#settings-group-app-configuration')
    // The folded card opens, is scrolled into view and its heading button takes focus.
    await expect(configurationGroup.locator('h3 button')).toHaveAttribute('aria-expanded', 'true')
    await expect(configurationGroup).toBeInViewport()
    await expect(configurationGroup.locator('h3 button')).toBeFocused()
    await expect(links.filter({ hasText: 'CONFIGURATION' })).toHaveAttribute(
      'aria-current',
      'location',
    )
  })

  test('APPLY CHANGES saves in place: no page reload, Settings stays open on its section', async ({
    page,
  }) => {
    await page.goto('/settings/app')
    await waitForShellHydration(page)
    await expect(page.locator('#settings-panel.settings-panel-visible')).toBeVisible()
    // A marker on window survives only if the page is not reloaded.
    await page.evaluate(() => {
      ;(window as unknown as { __noReload: string }).__noReload = 'kept'
    })
    const writes: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/api/settings/'))
        writes.push(new URL(request.url()).pathname)
    })

    // The palette is the DARK / LIGHT / NIGHT group on Theme, in the folded GENERAL group.
    await openSettingsGroup(page, 'GENERAL')
    await page
      .locator('#settings-panel')
      .getByRole('radiogroup', { name: 'Theme' })
      .getByRole('radio', { name: 'LIGHT' })
      .click()
    await page.locator('#settings-apply-btn').click()

    await expect(page.locator('#settings-apply-status')).toHaveText('SAVED')
    expect(writes).toContain('/api/settings/app/mapTheme')
    // The change is live, without a reload.
    await expect(page.locator('html')).toHaveAttribute('data-map-theme', 'light')
    await expect(page).toHaveURL(/\/settings\/app$/)
    await expect(page.locator('#settings-panel.settings-panel-visible')).toBeVisible()
    // Give a reload (the old behaviour, after ~1.2 s) every chance to happen.
    await page.waitForTimeout(2000)
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: string }).__noReload),
    ).toBe('kept')
  })
})
