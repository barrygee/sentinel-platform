# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`), step 2 (this repo), step 3 (optional components),
  step 4 (app root separate from platform root), step 5 (app identity), step 6 (installer and update),
  step 7 (web build), step 8 (single-section shell) and step 8b (radio split).
- **Next:** step 9, platform tests, CI and the first tag.
- **Source:** Sentinel `0464f667`, filtered with git-filter-repo. Left out: `services/sections`,
  `services/meshcore`, `frontend/spa-dist` and an old `backend/sentinel.db*`. Commit ids differ from
  Sentinel's. Code the sections had before they moved to `services/` is still in the history.
- **Expected to fail for now:** the web specs and type check listed under step 7, and the root `npm run lint` (step 9).
- **Workflows** run only when started by hand until step 9. `ci.yml` still names the removed folders.

## What step 3 left behind
- `sentinel_app/composition.py` lists components by name (`LIFECYCLE_ORDER`, `MANIFEST_ORDER`,
  `ROUTER_ORDER`) and imports only installed ones. `components.py` maps each id to its package.
  With every section installed, the lifecycles, manifests and routes match the baseline's in order.
- A component named in `SENTINEL_COMPONENTS` but not installed is logged and left out, not an error.
- `aprs_packet` is now `backend/platform/aprs_packet`.
- `docs/reference/api-access-matrix.md` covers only this repo's routes. The suite needs its own.

## What step 4 left behind
- `sentinel_app.native_paths.installation_roots()` gives both roots. The app root is the folder above the
  platform when it holds `sentinel-app.json`; otherwise the platform is its own app root, as before.
- **App root:** `sentinel.env`, `data/`, `logs/`, `.dev-data/`, `.venv/`, `spa-dist/`.
  **Platform root:** code, `decoder/`, `.native/` (built decoders), `frontend/assets`, `docs/`.
- `backend` cannot import `sentinel_app`, so the launchers pass the web build's folder in
  `SPA_DIST_DIRECTORY`. Unset, it is the platform's `frontend/spa-dist`.
- In the code, `checkout` always means the platform root.
- Checked with a dummy app (own venv, platform cloned into `sentinel/`): the app and SDR Manager start, the
  page and remotes come from the app's `spa-dist`, and nothing is written in the platform folder. The service
  files' paths were only printed, not installed, and no decoder was started.

## What step 5 left behind
- `sentinel_app/app_identity.py` reads `sentinel-app.json`: `id`, `title`, `portBase` and optional `components`.
  Other keys, including `decoders`, are ignored for now. A bad manifest stops every command, saying what to fix.
- **Names** for `"id": "air"`: command `sentinel-air`, units `sentinel-air.target` and `sentinel-air-*.service`,
  LaunchAgents `uk.sentinel-air.*`. The dash after `uk.sentinel` matters: the existing Sentinel manages every
  `uk.sentinel.*` agent as its own.
- **Ports** from `portBase`: +0 web, +1 service listener, +2 HTTPS, +3 ADS-B decoder, +4 voice PCM, +5 voice audio
  (UDP), +6 APRS, +7 AIS, +8 stub, +9 spare. SDR Manager stays on 8000, as there is one per machine.
- `components` is the default for `SENTINEL_COMPONENTS`; `sentinel.env` can still change it.
- A mounted app never moves in an older Sentinel's data. Without a manifest, names and ports are unchanged.
- Checked: two dummy apps ran beside the live Sentinel, each with its SDR Manager (simulated, on a port of its
  own) and one with the stub decoder. Service files were written to temporary folders only, never loaded.

## What step 6 left behind
- **Checked on Linux** with real systemd, on x86_64 without a dongle: two dummy apps side by side, one with the APRS
  and ADS-B decoders. Install, update with a moved submodule, sharing SDR Manager, handing it over and uninstall all worked.
- **Checked on a Mac** (macOS 27, Apple M2): a dummy app with the same decoders installed, updated and uninstalled beside
  the existing Sentinel, which was unchanged and kept its SDR Manager.
- **Not checked:** streaming from a dongle through the shared SDR Manager, `--hotspot`, and on the Mac the
  `/usr/local/bin` command, which needs sudo.
- `scripts/install/app-install.sh` is the app's `install.sh`, to copy into each app (step 10). It fetches missing
  submodules, then runs the platform's `install.sh`.
- `install.sh` asks `python -m sentinel_app.install_facts` for the app root, names, decoders and whether to run SDR
  Manager. It runs before the venv exists, so what it imports may use only the standard library.
- `.native/`, with the saved options, stays in the platform folder.
- **Decoders:** the manifest's `decoders` lists what may be built, from `aprs`, `ais`, `adsb`, `voice`; without it, none.
  An app that lists any needs a `decoders` dependency group in its `pyproject.toml` (step 10 onwards).
- **SDR Manager:** `service_control/sdr_manager_sharing.py` decides, from the installed service files. The first app with
  a radio runs it; later apps, and those without `radio` in `components`, don't. The user adds the shared one as an SDR
  host by hand. The original Sentinel always installs its own, so install it before any app.
- **Accounts:** all apps share one, as before (Barry's decision, because the apps must also run on macOS). `--user` can
  still separate them on Linux.
- The `--polkit` rule is now one file per app and covers only that app's units.

## What step 7 left behind
- `platform/web/config/appLayout.ts` reads `sentinel-app.json` for the web build: app root, build folder, backend port
  and remotes. `SPA_DIST_DIRECTORY` moves the build folder, as for the backend. It is the TypeScript side of
  `native_paths.py` and `app_identity.py`; keep them in step.
- **Sections** are found by package name, `@sentinel/section-<id>`, in `section/frontend` and
  `sections/*/section/frontend`, and kept if `components` lists them. A listed component that is neither the
  platform's nor found stops the build, so a new platform component must be added to `PLATFORM_COMPONENT_IDS`.
- **Platform remotes:** `radio` and `sdr-manager-local` are built when the app has `radio`, `sdr-manager-remote` when it is listed.
- `shell/sections.ts` gets its list from the generated module `virtual:sentinel-web-remotes` (`webRemotesPlugin`).
  `npm run build` in `frontend/vue` builds the shell, then each remote (`scripts/build-web-remotes.mts`).
  The build type-checks the shell without its specs (`tsconfig.build.json`).
- The dev server forwards to the app's own port, and may serve files from the app root.
- The platform's own `frontend/spa-dist` is git-ignored. Each app commits its `spa-dist/`.
- **Checked** in a browser with a stand-in API: the platform alone (no sections), and a dummy app with the real Space
  section, both built and in the dev server. The suite layout was only checked for finding its sections, not built.
- **Not checked:** `npm ci` on Linux beyond a dry run. (Step 8 ran the build on the real backend.)
- **Lock file:** `npm install` on a Mac drops `@emnapi/core`, `@emnapi/runtime` and `yaml`, and leaves removed workspaces
  marked `extraneous`. Both were put right by hand; look for them after changing workspaces.
- **Tests:** the new code is covered; `appLayout.ts` is held to 100%. Nine of the shell's 79 spec files still fail
  because they need section code, and six of those fail `vue-tsc --noEmit` too; step 9 sorts them. `sections.spec.ts`
  no longer registers the five real sections, as they aren't here: step 20 should bring that check back in the suite.
- The root `npm run lint` reports 23 errors in `docs/split/parity/*.cjs`. They were there before this step.

## What step 8 left behind
- **App name:** the manifest's `title` is now required by the web build too. It sets the page titles, the name beside
  the logo (`shell/appTitle.ts`) and the name a browser installs the app under. The backend gets it as `APP_TITLE`
  and puts it in `/assets/app-icons/<theme>/manifest.webmanifest`. Use `pageTitle()`, never a hard-coded `SENTINEL —`.
- **One registered section:** no section links in the nav bar or phone menu, and its page title is just the app's name.
  It goes by what is registered, not enabled, so Sentinel with one section left on is unchanged.
- **Landing section:** `firstEnabledDomain()` picks from the sections the app has, not from a fixed list starting with Air.
- **EXPORT ALL** writes only the settings file itself. Any other file comes from `registerConfigExport`. **Step 19 must
  register** `sdr_frequencies.json` (`/api/sdr/data/frequencies`) and `sdr_bandplan.json` (`/api/sdr/data/bandplan`) in
  the SDR section, or the suite's export loses them.
- **Unchanged:** the app icon is the same for every app; only the name differs.
- **Checked** on the real backend with a dummy Space app: titles, nav, landing from `/`, `/air/` and `/land/`, closing
  Settings, export, no failed requests, and a 320 px phone width.
- **Tests:** the new code is fully covered. `App.spec.ts` now uses stand-in sections, so only one of its tests still
  needs section code (the Air and Space alert services).

## What step 8b left behind
- **The `radio` capability is gone.** It is now two:

  | Capability | Composable | Provided by | Holds |
  |---|---|---|---|
  | `receivers` | `useReceivers()` | `@sentinel/radio`, wherever the hub runs | `listRadios`, `decoders` |
  | `listening` | `useListening()` | the SDR section | `connected`, `tune`, `restore`, `frequencies` |

  Hide a listening control while `useListening().available` is false. Specs use `provideFakeReceivers` and
  `provideFakeListening`.
- **New web package** `services/radio/frontend` (`@sentinel/radio`): the Radios card of Settings › SDR and the
  `receivers` capability. The hub's manifest now has a `ui`, so `/api/app/sections` lists it, with kind `radio`.
- **Settings › SDR** shows wherever the hub runs, whether or not the SDR section is there or switched on. A card that
  belongs to one section on a shared page sets `domain` on its `SettingItem`, and hides while that section is off.
- **Shared by the hub's package and SDR:** `shell-api/services/radiosApi.ts` (was the SDR section's `sdrRadiosApi.ts`)
  also holds `RADIOS_CHANGED_EVENT`.
- **For the web steps of Air, Sea and Comms (11 onward):** replace `getCapability('radio')` and `useRadio()`. Lists of
  radios and decoders use `receivers`; tuning and saved frequencies use `listening`.
- **For every app with a radio:** add `sentinel/services/radio/frontend` to the workspaces in its `package.json`.
- **For step 19 (SDR):**
  - Provide `listening`, without `decoders` and `listRadios`.
  - Delete what moved here: the Radios card and its parts in `settings/`, `services/sdrRadiosApi.ts`,
    `services/sdrManagerHosts.ts`, `composables/sdrDeviceEvents.ts` and `testing/fakeSdrManagerHosts.ts`. Keep the options and
    frequency cards, each with `domain: 'sdr'`.
  - Drop the store's own APRS and AIS state. Read the decoding radio from `receivers.decoders.activeRadioId`, and
    locked radios from `useRadioReservations()`. Two copies of that state would drift apart.
- **Checked** on the real backend with a dummy Sea app (Sea adapted as above, no SDR section) and a pretend `rtl_tcp`
  radio: added the radio in Settings, picked it for AIS, saw decoding start, then released it.
- **Not checked:** a real dongle, a Sentinel host with its SDRs, and APRS in a browser.
- **Tests:** `@sentinel/radio` is held to 100% coverage; the moved code kept its specs. Eight of the shell's 82 spec
  files still fail because they need section code (step 9).

## Backend tests in this repo
Run `uv run --project backend pytest --continue-on-collection-errors`. Baseline on `main`
after step 5: 5218 pass, 39 fail and 17 files don't import. After step 6, on Linux: 5221, 38 and 17. They need a section, the goldens of the whole app, or `spa-dist`;
step 9 sorts them. One does not: the real ADS-B decoder launch also fails in the baseline on this Mac.

## For later steps
- **Step 11 (app `package.json`):** its workspaces are `section/frontend`, `sentinel/frontend/vue`,
  `sentinel/platform/web/*` and `sentinel/services/sdr-manager-{local,remote}/frontend`. Copy the platform's `overrides`:
  npm reads them only from the root. Build with `npm run build --prefix sentinel/frontend/vue`.
- **Step 22 (side by side):** `sentinel logs` in the existing Sentinel on Linux reads `sentinel-*`, so it also shows the
  other apps' logs. Browsers share the `sdr_manager_session` cookie between ports of one host.
- **Step 10 (app `pyproject.toml`):**
  - Depend on `sentinel-backend` with `{ path = "sentinel/backend", package = false }`, as it can't be
    built, and repeat the `[tool.uv.sources]` entries of `backend/pyproject.toml`.
  - **Lock the platform's versions** (`backend/uv.lock`). With the newest FastAPI (0.170.2) and Starlette
    (1.11.2) the app starts, but the request guard sees 11 endpoints instead of about 95 and answers 503
    for the rest.
  - Git-ignore the app root folders listed under step 4. `sentinel dev` reloads on platform code only;
    add the app's `section/` to `RELOAD_FOLDERS`.
- **Section repos** must declare the dependencies removed here: `sgp4` (Space); `cryptography`,
  `aiomqtt` and `meshcore` (Comms, for MeshCore). Each also brings its own import-linter contract; the
  originals are in the baseline's `backend/pyproject.toml`.
- **Step 16 (Comms):** delete `sentinel_comms/aprs_packet` and import `backend.platform.aprs_packet`.
  Take `backend/scripts/refresh_repeaters.py`, its test and its import-linter exception.
- **Steps 18 and 20 (SDR, suite):** bring back the `isolate_sdr_data_files` fixture from the baseline's root
  `conftest.py`. Without it, tests can overwrite the SDR seed files.

## Step 9 scope
See step 9 in `PLAN.md`: make the platform's own tests and CI pass without section code, then tag `v0.1.0`.
