import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { installDefaultMocks, installUnavailableSections } from './support/mockApi'
import { waitForShellHydration } from './support/hydrationGate'

/**
 * A section whose federation remote cannot be loaded (its container is down,
 * or its files are missing) must not take the app down — plan §3.5. The shell
 * registers a stand-in in its place: the nav link stays, marked unavailable,
 * and its route explains what happened. That the other sections keep working
 * is for the sentinel repo to test, which has some.
 */

/** The desktop domain nav (the mobile overlay repeats the same links). */
function domainNav(page: Page) {
  return page.getByRole('navigation', { name: /domains/i })
}

test.describe('Section remote down', () => {
  test.beforeEach(async ({ page }) => {
    await installDefaultMocks(page)
    await installUnavailableSections(page)
  })

  test("shows the unavailable page on the section's route", async ({ page }) => {
    await page.goto('/sea/')
    await waitForShellHydration(page)

    await expect(page).toHaveURL(/\/sea\/$/)
    await expect(page.getByRole('heading', { level: 1, name: 'SEA is unavailable' })).toBeVisible()
    await expect(page.locator('main#main')).toContainText('reload the page to try again')
  })

  test('keeps the nav link, marked unavailable', async ({ page }) => {
    await page.goto('/air/')
    await waitForShellHydration(page)

    await expect(domainNav(page).getByRole('link', { name: 'SEA' })).toHaveAttribute(
      'data-unavailable',
      'true',
    )
  })

  test('the unavailable page does not hide the shell chrome', async ({ page }) => {
    await page.goto('/sea/')
    await waitForShellHydration(page)

    // A section view with no data source sets body[data-no-data], which hides
    // the sidebar and footer; the stand-in never does.
    await expect(page.locator('body')).not.toHaveAttribute('data-no-data')
    await expect(page.getByRole('button', { name: /^settings$/i })).toBeVisible()
  })

  test('the unavailable page has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/sea/')
    await waitForShellHydration(page)
    await expect(page.getByRole('heading', { name: 'SEA is unavailable' })).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .exclude('.maplibregl-map')
      .analyze()

    expect(results.violations).toEqual([])
  })
})

test("a platform service's remote being down adds no nav link and leaves Settings working", async ({
  page,
}) => {
  await installDefaultMocks(page)
  await page.route('/remotes/radio/**', (route) => route.abort())
  await page.goto('/settings/app')
  await waitForShellHydration(page)

  await expect(domainNav(page)).toHaveCount(0)
  await expect(page.locator('#settings-section-heading')).toHaveText(/app settings/i)
})
