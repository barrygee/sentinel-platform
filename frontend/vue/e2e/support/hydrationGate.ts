import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

/**
 * Wait for the Sentinel shell to fully hydrate before making assertions.
 *
 * The footer's Settings button is the signal: App.vue renders it only once Vue
 * has mounted and the router has settled. The section nav can't be: with no
 * section installed the header has none.
 *
 * The `<main id="main">` landmark is also awaited (via `toBeAttached` rather
 * than `toBeVisible` — the main element collapses to zero height because its
 * children are positioned absolutely).
 *
 * Extract from `a11y.spec.ts` so every spec can import a single shared gate
 * rather than duplicating the same two-line pattern.
 */
export async function waitForShellHydration(page: Page): Promise<void> {
  await expect(page.locator('#settings-btn')).toBeAttached()
  await expect(page.locator('main#main')).toBeAttached()
}
