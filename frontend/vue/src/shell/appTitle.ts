import { appTitle } from 'virtual:sentinel-app-title'

const PRODUCT_NAME = 'SENTINEL'

/** The app's name in capitals, as page titles and the nav bar show it, e.g. `SENTINEL SPACE`. */
const APP_NAME = appTitle.toUpperCase()

/**
 * What the nav bar writes beside the SENTINEL logo: the rest of the app's name
 * (`SPACE`), nothing for Sentinel itself, or the whole name of an app that is
 * not called Sentinel something.
 */
export const NAME_BESIDE_LOGO =
  APP_NAME === PRODUCT_NAME || APP_NAME.startsWith(`${PRODUCT_NAME} `)
    ? APP_NAME.slice(PRODUCT_NAME.length).trim()
    : APP_NAME

/** The window title of a view (WCAG 2.4.2), e.g. `SENTINEL — SETTINGS`; without one, the app's name. */
export function pageTitle(viewName = ''): string {
  return viewName ? `${APP_NAME} — ${viewName}` : APP_NAME
}
