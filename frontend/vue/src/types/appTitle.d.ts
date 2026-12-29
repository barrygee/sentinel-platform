/** The app's name, from its `sentinel-app.json` (`appTitlePlugin` in platform/web/config/vite.ts). */
declare module 'virtual:sentinel-app-title' {
  /** e.g. `Sentinel Space`; `Sentinel` when no app mounts the platform. */
  export const appTitle: string
}
