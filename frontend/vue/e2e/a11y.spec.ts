import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { waitForShellHydration } from './support/hydrationGate'
import { installDefaultMocks } from './support/mockApi'
import { clearPersistedState } from './support/seedStore'

/**
 * Live accessibility audit — runs the real axe-core engine in a real browser
 * against the running SPA. This is the verification pass that the static audit
 * and the in-process `jest-axe` unit suite cannot fully provide: only a real
 * browser computes layout, so layout-dependent WCAG 2.2 AA rules — colour
 * contrast and Target Size (2.5.8) in particular — are exercised here.
 */

/** The shell's own pages. Each section audits its own view. */
const SHELL_ROUTES = [
  { name: 'home, with no section installed', path: '/' },
  { name: 'getting-started guide', path: '/getting-started/' },
] as const

/** WCAG 2.0 / 2.1 / 2.2 Level A + AA — the bar the project targets. */
const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/**
 * Run axe over the current page, scoped to the project's WCAG AA bar.
 *
 * The MapLibre GL canvas is excluded: a WebGL canvas is inherently opaque to
 * assistive tech, so axe can say nothing useful about its *content*. The map's
 * accessibility is provided instead by an accessible region name plus a sidebar
 * list/data alternative (phase 8-5), and its third-party sub-controls
 * (zoom/attribution) are outside this app's remediation scope.
 */
async function auditPage(page: Page) {
  return new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).exclude('.maplibregl-map').analyze()
}

test.describe('Live accessibility audit (axe-core, WCAG 2.2 AA)', () => {
  for (const { name, path } of SHELL_ROUTES) {
    test(`${name} has no WCAG 2.2 AA violations`, async ({ page }) => {
      // A full-page axe run is the most expensive thing in the suite; several
      // can land on the same cores at once, so give each a tripled budget.
      test.slow()
      await clearPersistedState(page)
      await installDefaultMocks(page)
      await page.goto(path)
      await waitForShellHydration(page)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()

      const results = await auditPage(page)

      // Surface the rule ids in the failure message so a regression is readable
      // without opening the HTML report.
      expect(
        results.violations,
        `axe violations on ${path}: ${results.violations.map((violation) => violation.id).join(', ')}`,
      ).toEqual([])
    })
  }

  // Settings is a light page with its own greys: a caption or description that
  // reads fine on the dark views can fall under AA here (it did, at 2.2:1).
  for (const section of ['app', 'sdr']) {
    test(`Settings › ${section} has no WCAG 2.2 AA violations`, async ({ page }) => {
      test.slow()
      await clearPersistedState(page)
      await installDefaultMocks(page)
      await page.goto(`/settings/${section}`)
      await waitForShellHydration(page)
      await expect(page.locator('#settings-section-heading')).toBeVisible()

      const results = await auditPage(page)

      expect(
        results.violations,
        `axe violations on /settings/${section}: ${results.violations.map((violation) => violation.id).join(', ')}`,
      ).toEqual([])
    })
  }
})
