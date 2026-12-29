import { test, expect } from '@playwright/test'
import { waitForShellHydration } from './support/hydrationGate'
import { installDefaultMocks, installUnavailableSections } from './support/mockApi'
import { clearPersistedState } from './support/seedStore'

/**
 * Settings URLs: `/settings/<section>` is a page of its own — the same
 * full-screen Settings panel — so a link opens a settings page directly. Going
 * there leaves the section you were on, as a section link does (its view
 * unmounts, SDR audio plays on); closing returns to it. The URL follows the
 * panel (open, section switch, close) and Back/Forward close and reopen it.
 */
const dialog = '#settings-panel.settings-panel-visible'
const footerSettingsButton = '#settings-btn'
// A section's view: here the page the shell shows for one it could not load.
const sectionView = '#main h1:text("is unavailable")'

test.describe('Settings URLs', () => {
  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await installUnavailableSections(page)
  })

  test('a link opens that Settings page on its own, and closing goes to its section', async ({
    page,
  }) => {
    await page.goto('/settings/sdr')
    await waitForShellHydration(page)

    await expect(page.locator(dialog)).toBeVisible()
    await expect(page.locator('#settings-section-heading')).toHaveText(/sdr settings/i)
    await expect(page).toHaveURL(/\/settings\/sdr$/)
    await expect(page).toHaveTitle('SENTINEL — SETTINGS')
    // A page of its own: no section view is mounted under it.
    await expect(page.locator(sectionView)).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/sdr\/$/)
    await expect(page.locator(sectionView)).toHaveCount(1)
  })

  test('a link to a section the panel does not offer lands on App Settings', async ({ page }) => {
    await page.goto('/settings/nonsense')
    await waitForShellHydration(page)

    await expect(page).toHaveURL(/\/settings\/app$/)
    await expect(page.locator('#settings-section-heading')).toHaveText(/app settings/i)
  })

  test('the URL follows the panel: open, switch section, close', async ({ page }) => {
    await page.goto('/space/')
    await waitForShellHydration(page)

    await expect(page.locator(sectionView)).toHaveCount(1)
    await page.locator(footerSettingsButton).click()
    await expect(page.locator(dialog)).toBeVisible()
    await expect(page).toHaveURL(/\/settings\/app$/)
    // Settings is its own page: SPACE's view has gone, as for any section link.
    await expect(page.locator(sectionView)).toHaveCount(0)

    await page
      .locator('#settings-sidebar .settings-nav-item:has(.settings-nav-item-label:text-is("SDR"))')
      .click()
    await expect(page).toHaveURL(/\/settings\/sdr$/)

    await page.keyboard.press('Escape')
    await expect(page.locator(dialog)).toHaveCount(0)
    await expect(page).toHaveURL(/\/space\/$/)
    await expect(page.locator(sectionView)).toHaveCount(1)
  })

  test('Back closes the panel and Forward reopens it on the same section', async ({ page }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)
    await page.locator(footerSettingsButton).click()
    await page
      .locator('#settings-sidebar .settings-nav-item:has(.settings-nav-item-label:text-is("SDR"))')
      .click()
    await expect(page).toHaveURL(/\/settings\/sdr$/)

    await page.goBack()
    await expect(page).toHaveURL(/\/air\/$/)
    await expect(page.locator(dialog)).toHaveCount(0)

    await page.goForward()
    await expect(page).toHaveURL(/\/settings\/sdr$/)
    await expect(page.locator(dialog)).toBeVisible()
    await expect(page.locator('#settings-section-heading')).toHaveText(/sdr settings/i)
  })
})
