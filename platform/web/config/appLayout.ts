/**
 * Which app the web build is for: its name, its folders, its backend's port and
 * the remotes it is made of, from the app root's `sentinel-app.json`.
 *
 * The TypeScript side of `sentinel_app/native_paths.py` (the two roots) and
 * `sentinel_app/app_identity.py` (the manifest); keep them in step. The folder
 * above this repo is the app root when it holds the manifest. Otherwise the
 * platform is its own app root, with no sections.
 *
 * It imports nothing but Node, so `scripts/build-web-remotes.mts` can use it
 * without loading Vite.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** This repo's checkout, from this file's location (platform/web/config). */
export const PLATFORM_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

const APP_MANIFEST_FILE_NAME = 'sentinel-app.json'

/** The environment variable the launchers also use to say where the web build is. */
const SPA_DIST_DIRECTORY_VARIABLE = 'SPA_DIST_DIRECTORY'

/** The name and web port of a platform that no app mounts (`STANDALONE_IDENTITY`). */
const STANDALONE_TITLE = 'Sentinel'
const STANDALONE_WEB_PORT = 8080

const SECTION_PACKAGE_PREFIX = '@sentinel/section-'

/** The components that are not sections. Anything else a manifest lists must have a web package. */
const PLATFORM_COMPONENT_IDS: ReadonlySet<string> = new Set([
  'core',
  'docs',
  'radio',
  'sdr-manager-remote',
])

/** The platform's own remotes. Each one's id is also its kind and its folder in `services/`. */
export type PlatformRemoteId = 'radio' | 'sdr-manager-local' | 'sdr-manager-remote'

/**
 * What a remote is: a map section, or a service of the platform's (the radio hub,
 * the SDR Managers), whose remote adds settings and capabilities but no section.
 */
export type WebRemoteKind = 'section' | PlatformRemoteId

/** One package the shell loads as a remote. */
export interface WebRemote {
  id: string
  kind: WebRemoteKind
  /** The package folder, holding its `package.json` and `vite.config.ts`. */
  packageDirectory: string
  /** The specifier of the module whose default export registers it with the shell. */
  registerModule: string
  /** The same module's file, relative to `packageDirectory`. */
  registerFile: string
}

/** The app a web build is for. */
export interface AppLayout {
  /** The app's name, e.g. `Sentinel Space`. */
  title: string
  platformRoot: string
  /** The folder holding `sentinel-app.json`; `platformRoot` when no app mounts the platform. */
  appRoot: string
  /** Where the shell is built; the remotes go below it, in `remotes/<id>/`. */
  spaDistDirectory: string
  /** The port the app's backend serves on, which the dev server forwards to. */
  webPort: number
  /** Every remote the app is made of: its sections, then the platform services it uses. */
  remotes: WebRemote[]
}

interface AppManifest {
  title: string
  /** Null when the manifest lists none, which means everything installed. */
  components: ReadonlySet<string> | null
  webPort: number
}

/** Reads the manifest values the web build needs. The backend checks the rest. */
function readAppManifest(manifestFile: string): AppManifest {
  let manifest: unknown
  try {
    manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
  } catch (error) {
    throw new Error(`${manifestFile}: ${(error as Error).message}`, { cause: error })
  }
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error(`${manifestFile}: it must hold one JSON object`)
  }
  const { title, components, portBase } = manifest as Record<string, unknown>
  if (typeof title !== 'string' || title.trim() === '') {
    throw new Error(`${manifestFile}: "title" must be the app's name`)
  }
  if (typeof portBase !== 'number' || !Number.isInteger(portBase)) {
    throw new Error(`${manifestFile}: "portBase" must be a whole number`)
  }
  const identity = { title: title.trim(), webPort: portBase }
  if (components === undefined) return { ...identity, components: null }
  if (!Array.isArray(components) || !components.every((entry) => typeof entry === 'string')) {
    throw new Error(`${manifestFile}: "components" must be a list of component ids`)
  }
  // Trimmed and lower-cased as the backend reads them (`parse_component_list`).
  return {
    ...identity,
    components: new Set(components.map((entry) => entry.trim().toLowerCase())),
  }
}

/**
 * The folders that may hold a section's web package: `section/frontend` in a
 * section app, and `sections/<id>/section/frontend` in the main app, which mounts
 * the section repos.
 */
function sectionPackageDirectories(appRoot: string): string[] {
  const mountedSectionsDirectory = resolve(appRoot, 'sections')
  const mountedSections = existsSync(mountedSectionsDirectory)
    ? readdirSync(mountedSectionsDirectory).sort()
    : []
  return [
    resolve(appRoot, 'section/frontend'),
    ...mountedSections.map((folder) =>
      resolve(mountedSectionsDirectory, folder, 'section/frontend'),
    ),
  ].filter((directory) => existsSync(resolve(directory, 'package.json')))
}

/** The section whose web package is in `packageDirectory`; its id comes from the package's name. */
function sectionRemote(packageDirectory: string): WebRemote {
  const packageFile = resolve(packageDirectory, 'package.json')
  const { name } = JSON.parse(readFileSync(packageFile, 'utf8')) as { name?: unknown }
  if (typeof name !== 'string' || !name.startsWith(SECTION_PACKAGE_PREFIX)) {
    throw new Error(`${packageFile}: "name" must be "${SECTION_PACKAGE_PREFIX}<id>"`)
  }
  return {
    id: name.slice(SECTION_PACKAGE_PREFIX.length),
    kind: 'section',
    packageDirectory,
    registerModule: `${name}/section`,
    registerFile: 'src/section.ts',
  }
}

/** The remote of a platform service, whose package is in this repo. */
function platformRemote(id: PlatformRemoteId, platformRoot: string): WebRemote {
  return {
    id,
    kind: id,
    packageDirectory: resolve(platformRoot, 'services', id, 'frontend'),
    registerModule: `@sentinel/${id}/register`,
    registerFile: 'src/register.ts',
  }
}

/**
 * The remotes of the app at `appRoot`.
 *
 * @throws If the manifest lists a component that is neither the platform's nor
 *   a section with a web package here: a build quietly missing its section
 *   would otherwise only show up in the browser.
 */
function appRemotes(
  platformRoot: string,
  appRoot: string,
  components: ReadonlySet<string> | null,
): WebRemote[] {
  const isIncluded = (componentId: string): boolean =>
    components === null || components.has(componentId)

  const sections = sectionPackageDirectories(appRoot).map(sectionRemote)
  const missing = [...(components ?? [])].filter(
    (componentId) =>
      !PLATFORM_COMPONENT_IDS.has(componentId) &&
      !sections.some((section) => section.id === componentId),
  )
  if (missing.length > 0) {
    throw new Error(
      `${resolve(appRoot, APP_MANIFEST_FILE_NAME)}: no web package found for ${missing.join(', ')}; ` +
        'looked in section/frontend and sections/*/section/frontend (are the submodules fetched?)',
    )
  }

  const remotes = sections.filter((section) => isIncluded(section.id))
  if (isIncluded('radio')) {
    remotes.push(platformRemote('radio', platformRoot))
    // Not a component of its own: it comes with the radio hub, as in
    // `AppIdentity.uses_radio`. The backend lists it only where it is installed.
    remotes.push(platformRemote('sdr-manager-local', platformRoot))
  }
  if (isIncluded('sdr-manager-remote')) {
    remotes.push(platformRemote('sdr-manager-remote', platformRoot))
  }
  return remotes
}

/**
 * The layout of the app that mounts `platformRoot`.
 *
 * `SPA_DIST_DIRECTORY` in `environment` moves the web build, as it does for the backend.
 *
 * @throws If the manifest, or a section's `package.json`, is wrong.
 */
export function readAppLayout(
  platformRoot: string = PLATFORM_ROOT,
  environment: Record<string, string | undefined> = process.env,
): AppLayout {
  const parentDirectory = dirname(platformRoot)
  const isMounted = existsSync(resolve(parentDirectory, APP_MANIFEST_FILE_NAME))
  const appRoot = isMounted ? parentDirectory : platformRoot
  const manifest = isMounted
    ? readAppManifest(resolve(appRoot, APP_MANIFEST_FILE_NAME))
    : { title: STANDALONE_TITLE, components: null, webPort: STANDALONE_WEB_PORT }

  const requestedDirectory = environment[SPA_DIST_DIRECTORY_VARIABLE]?.trim()
  const defaultDirectory = resolve(appRoot, isMounted ? 'spa-dist' : 'frontend/spa-dist')
  return {
    title: manifest.title,
    platformRoot,
    appRoot,
    spaDistDirectory: requestedDirectory ? resolve(requestedDirectory) : defaultDirectory,
    webPort: manifest.webPort,
    remotes: appRemotes(platformRoot, appRoot, manifest.components),
  }
}
