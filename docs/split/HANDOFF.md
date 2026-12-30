# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`), step 2 (this repo), step 3 (optional components),
  step 4 (app root separate from platform root), step 5 (app identity), step 6 (installer and update),
  step 7 (web build), step 8 (single-section shell), step 8b (radio split), step 9 (platform tests and CI),
  step 10 (the Space repo and its backend), step 11 (the Space web app), step 12 (its native install and README),
  step 13 (the Air repo and its backend), step 14 (Air's web app, install, CI, README and guide), step 15 (Sea, complete), step 16 (the Comms repo and its backend), step 17 (Comms's web app, install, CI, README and guide), step 18 (the SDR repo and its backend), step 19 (SDR's web app, install, CI, README and guide), step 20 (`sentinel-suite`), step 21 (the suite's browser specs and native smoke CI) and step 22 (side by side, docs and tags).
- **The split is finished.** Nothing is queued. What was never checked is listed in [Not checked by the end](#not-checked-by-the-end).
- **Source:** Sentinel `0464f667`, filtered with git-filter-repo. Left out: `services/sections`,
  `services/meshcore`, `frontend/spa-dist` and an old `backend/sentinel.db*`. Commit ids differ from
  Sentinel's. Code the sections had before they moved to `services/` is still in the history.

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
- **Not checked:** streaming from a dongle through the shared SDR Manager, and `--hotspot`. (The Mac's `/usr/local/bin`
  command was checked later, with Space: step 12.)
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
- **Tests:** `appLayout.ts` is held to 100%.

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
- **Tests:** `@sentinel/radio` is held to 100% coverage.

## What step 9 left behind
- **Every check passes without section code.** Tests that need a section are listed in `set-aside.md`, with the step that
  takes each and how to fetch it.
- **Build first:** the backend tests and `guard_policy_artifacts --check` need `frontend/spa-dist`
  (`npm run build:spa`). Without it 5 backend tests fail, and the access matrix loses four rows.
- **Stand-ins for sections:** `frontend/vue/src/test/standInSections.ts` for the shell's specs, and
  `installUnavailableSections` for its browser specs.
- **CI** runs on PRs and pushes to `main`. The native install smoke is skipped on PRs; start it for a branch with
  `gh workflow run ci.yml --ref <branch>`. The macOS smoke runs only when started.
- **`changelog.yml` is still manual.** It needs a write deploy key and its `CHANGELOG_DEPLOY_KEY` secret, which only
  Barry can add.
- **A test that starts a decoder must set `CONFIG_URL`.** Without it the ADS-B decoder asks `127.0.0.1:8080`, which on a
  developer's machine may be a running Sentinel, and connects to its radio.

## What step 10 left behind
- **`~/code/sentinel-space`** (`barrygee/sentinel-space`, public): `main` is the filtered history (134 commits, only
  `section/`); the app itself came on `feat/space-backend`. It mounts `v0.1.0`.
- **To make the next repo**, clone `~/code/sentinel-split/baseline` with `--no-local --single-branch`, delete Sentinel's
  `v0.1.0` tag, then run `uvx git-filter-repo --force --path services/sections/<id>/ --path-rename services/sections/<id>/:section/`.
  Copy from `sentinel-space`: `pyproject.toml`, `pytest.ini`, `conftest.py`, `.gitignore`, `.coveragerc`, `LICENSE`,
  `NOTICE`, `install.sh` and `CLAUDE.md`.
- **`pyproject.toml`:** `constraint-dependencies` holds the platform's locked versions, because a path dependency brings
  only version ranges. Newer FastAPI and Starlette make the request guard answer 503 for most routes. Refresh the list
  each time the pin moves.
- **A section's own dependencies** go in `section/backend/pyproject.toml`, so the suite gets them too. Lock them at the
  baseline's versions (`uv lock --upgrade-package sgp4==2.25`). The section's own `uv.lock` was deleted.
- **Test fixtures:** the app's `conftest.py` loads this repo's `conftest.py` from the submodule.
- **`sentinel dev`** now also reloads on the app's `section/` and `sections/`. That is newer than `v0.1.0`: tag `v0.1.1`
  after merging it, and move Space's pin.
- **Checked** with `sentinel dev` and a temporary data folder: it starts on 8120, Space's routes answer, and Air's and
  SDR's don't exist. `/api/app/sections` is empty until step 11 builds the web app.
- **Tests:** 77 pass and 6 skip: the baseline's, the lifecycle test, and `app_tests/` for the app's own `conftest.py`
  (copy it to each app, changing the route it asks for). The 6 skip because their fixed 2024 orbit is
  too old to propagate, so nothing tests satellite positions. Checked by hand with a current orbit.
- **`satellite_radio.json`** and `fetch_amateur_radio_data.py` are Space's but still live in the platform's `backend/`.
- **Not done:** CI (step 11).

## What step 11 left behind
- **To give the next app its web build**, copy from `sentinel-space`: `package.json`, `.npmrc`, `.nvmrc`, `tsconfig.json`,
  `eslint.config.ts`, `playwright.config.ts` (change its port), `.github/workflows/ci.yml` and `e2e/`.
- **Workspaces:** every app needs all four platform service packages, `sentinel/services/radio/frontend` included, even
  without a radio: the shell's `package.json` depends on them. Only the listed components are built.
- **Lock file:** start from the platform's `package-lock.json`, so the versions stay the tested ones: put `sentinel/` before
  each workspace path and link, replace the root entry, then run `npm install`. On a Mac, copy `@emnapi/core` and
  `@emnapi/runtime` back in afterwards. Compare what it added with the baseline's lock.
- **Browser specs** import the platform's stubs from `sentinel/frontend/vue/e2e/support/`; `e2e/support/spaceApp.ts` lists
  only this app's section and adds its API. They run against `spa-dist/` on port 4120, not Vite's 4173.
- **Listening:** the pass scheduler and `SatelliteActionRow.vue` now use `listening`. Without the SDR section, auto-tune,
  record and the overlap warning are hidden, and no tuning alert appears (G4 and G5 for Space).
- **Set-aside tests:** `space.spec.ts` and Space's parts of the settings, accessibility and settings catalogue specs were
  taken. The sidebar's Space test was not: `spaceSidebarFilter.spec.ts` already covers it, and the suite gets the full spec.
- **New tests:** `e2e/standalone.spec.ts` checks the app's name, the missing section links and the hidden radio controls.
  Copy it to each app.
- **Checked** on the real backend beside the baseline, with current orbits and real map tiles, at desktop and phone widths:
  filter, satellite details, passes, pass alerts, globe, settings groups and EXPORT ALL match, apart from the hidden
  controls. No failed requests, and no requests to other hosts.
- **CI** passes, and its Linux build is identical to the committed `spa-dist/` from a Mac. It only warns if they differ.
- **No CI token:** the repos are public, so a workflow's own token can fetch the platform. Space's CI was first written for
  a private platform, with a `PLATFORM_READ_TOKEN` secret. Don't copy that to the next app: leave `token:` out of each checkout.

## What step 12 left behind
- **`docs/new-app.md`** is the recipe for the next apps: repo, backend, web app, install and README in one place.
- **No code changed.** Space's `install.sh` and manifest worked as they were. The step added its README.
- **Checked on a Mac** (macOS 27, Apple M2), from a fresh clone beside the running Sentinel: install (2 minutes), `doctor`,
  restart, an update that moved the platform pin, and uninstall. Data and `sentinel.env` survived the update. The page
  opened with no failed requests and none to other hosts. Sentinel kept its services, files and process ids.
- **Checked from a clean clone:** the README's developer commands, except hot reload (`npm run dev`). The build is identical
  to the committed `spa-dist/`.
- **Checked on a Mac since:** the `/usr/local/bin/sentinel-space` command, which needs sudo to install.
- **Not checked:** Space on Linux (step 6 checked the installer there with dummy apps).
- **The in-app guide was the full Sentinel's in every app.** Fixed in the platform since: see the next section.

## An app's own getting-started guide (after step 12)
- **What each app must add:** one file, `docs/getting-started.md` in the app's root. Nothing else: no manifest key, setting
  or build. `docs/new-app.md`, step 7, says what to write in it.
- **With the file,** `/getting-started/` shows that guide alone, without tabs. **Without it,** the platform's two guides show
  as before. A file that is there but can't be read gives "Guide unavailable", not the wrong guide.
- **SDR Manager-only mode** always shows the platform's guides.
- **How:** the launcher passes the path in `APP_GUIDE_FILE` (`InstallationRoots.app_guide_file`), and
  `sentinel_docs/library.py` picks. The route answers `{"guides": {"app": …}}` instead of the platform's two keys.
- **Released in `v0.1.2`.** Start the next apps from that tag or a newer one.
- **Space has its guide** and is on `v0.1.2`. Copy its `docs/getting-started.md` as the starting point for the next app's.
- **Checked** by following Space's guide in the real app from an empty data folder. **Not checked:** downloading orbit data
  (CelesTrak could not be reached from that machine, so a file was loaded with TLE Import) and downloading map tiles.

## What step 13 left behind
- **`~/code/sentinel-air`**, on `v0.1.2`: `main` is the filtered history (226 commits, only `section/`); the app itself is on
  `feat/air-backend`. No platform code changed.
- **An app with a decoder** differs from Space in two places: `components` and `decoders` in the manifest, and a `decoders`
  dependency group. Copy both from Air. The group is the platform's own, although ADS-B's readsb needs nothing from it.
- **A moved test** read `default_config.json` by counting parent folders. It now starts from `backend.config`'s own path. Look for
  `parents[` in the next sections' tests.
- **Simulated dongles send no signal.** `SDR_MANAGER_LOCAL_HARDWARE=fake` lets an app pick, claim and tune one, but something
  else must serve `rtl_tcp` on its port. Air's `CLAUDE.md` has the commands.
- **Changing or claiming the ADS-B source** needs a browser: the request guard answers `curl` with 404.
- **A decoder run by hand** needs `sentinel/.native/bin` on `PATH`. The installed service sets it.
- **Checked** on a Mac with `sentinel dev`, a simulated dongle and a generated 1090 MHz signal: the source was picked, claimed and
  tuned, readsb (built by the platform's script) decoded three aircraft, and the one with a position came back from
  `/api/air/adsb/point`. The running Sentinel and its dongles were not used.
- **Not checked:** a real dongle, Linux, and `install.sh`, which needs `spa-dist/` (step 14).
- **Tests:** 231 pass: the baseline's, Air's lifecycle tests, and `app_tests/`.

## What step 14 left behind
- **`~/code/sentinel-air`** has its web app, `spa-dist/`, CI, README and guide, on `feat/air-web-app`, still on `v0.1.2`.
- **Listening:** without the SDR section, an airport's frequencies are plain text instead of tune buttons. Choosing the
  ADS-B SDR uses `receivers`.
- **Browser specs need a chosen radio.** The platform's stubs no longer include a section's chosen SDR, so the "No SDR
  configured" card covers the map and its controls. `e2e/support/airApp.ts` adds the setting; do the same for Sea and Comms.
- **`sentinel dev` can't reach SDR Manager:** `/api/sdr-manager/local/*` answers with the page's HTML, because only
  `sentinel run app` has the proxy. Use that to check anything on Settings › SDR › This machine.
- **Simulated dongles use ports from 14000,** where a real SDR Manager may already be listening. Set
  `SDR_MANAGER_LOCAL_INTERNAL_PORT_BASE=15000` for them.
- **Adding a shared SDR Manager** by its address also asks the user to compare a certificate fingerprint and click
  **TRUST AND ADD**. The guide and README need that step.
- **`ADSB_OFFGRID_URL` alone is not enough:** Air's map stays covered until an ADS-B SDR is chosen.
- **Two platform guides corrected:** a new dongle starts switched on, so clicking its switch turned it off.
- **Checked** on the real backend beside the baseline, with made-up aircraft and a simulated dongle, at desktop and phone
  widths: aircraft, airports, military bases and alerts match, apart from the tune buttons. No requests to other hosts.
  EXPORT ALL was not pressed.
- **Checked on a Mac** beside the running Sentinel: install (readsb was built), `doctor`, restart, update, uninstall, and
  using another app's SDR Manager. Sentinel kept its process ids.
- **Not checked:** a real dongle, Linux, the `/usr/local/bin/sentinel-air` command, downloading map tiles, and `npm run dev`.
- **Tests:** Air's web package is held to 100% coverage. New: `settings.spec.ts` (its settings catalogue) and
  `e2e/standalone.spec.ts`. Its sidebar tabs were already covered by `airSidebarFilter.spec.ts`.

## What step 15 left behind
- **`~/code/sentinel-sea`**, on `v0.1.2`: `main` is the filtered history (101 commits, only `section/`); the whole app is on
  `feat/sea-app`. No platform code changed.
- **Adding a dongle has one more step than in Air.** Sea's picker (`RadioSelect`) lists *radios*, not devices, so the user must press
  **ADD** beside the dongle in Settings › SDR first. Comms uses the same picker: keep that step in its README and guide.
- **Listening:** without the SDR section, a port's VHF channels are plain text instead of tune buttons.
- **Messages naming `sentinel …`** act on the original Sentinel when a user follows them. Sea's stopped-decoder notice now says "this
  app's `decoders enable ais` command". Look for the same in Comms and SDR.
- **Lock file:** copying Air's `package-lock.json` and swapping the names is enough. `npm install` only dropped its `peer` markers.
- **AIS without a dongle:** a script served `rtl_tcp` with AIS modulated on both channels, added as a remote SDR device. The script was
  not kept. `sentinel-sea/CLAUDE.md` says what it must send.
- **Fixed in Sea, still in the original Sentinel:** if the chosen radio couldn't be reached at start-up or when the setting was saved,
  decoding never started and the map said "No SDR configured" although one was chosen. Sea now reports `receiver-down` with the
  reason, and tries again every minute. Comms had the same fault: see step 16.
- **Checked** on the real backend beside the baseline, with two made-up ships, at desktop and phone widths: map, ship details and
  ports match, apart from the tune buttons. The guide's dongle steps were followed with a simulated dongle. EXPORT ALL works.
- **Checked on a Mac** beside the running Sentinel: install (Direwolf was built), `doctor`, restart, update and uninstall. Decoding
  resumed by itself after the update. Sentinel kept its process ids. `npm run dev` works.
- **Not checked:** a real dongle, Linux, using another app's SDR Manager, the `/usr/local/bin/sentinel-sea` command, and downloading map tiles.
- **Tests:** Sea's web package is held to 100% coverage. 224 backend tests and 15 browser specs pass.

## What step 16 left behind
- **`~/code/sentinel-comms`**, on `v0.1.2`: `main` is the filtered history (152 commits); the backend is on `feat/comms-backend`.
- **MeshCore is in the Comms repo, beside the section:** `meshcore/backend` (`sentinel_meshcore`) and `meshcore/frontend`
  (`@sentinel/meshcore`), with their own tests. It still imports nothing from Sentinel, and import-linter checks that.
  Its libraries (`aiomqtt`, `meshcore`, `cryptography`) are now ordinary dependencies of its package.
- **Step 17 must add `meshcore/frontend` to the npm workspaces,** beside `section/frontend`. The suite (step 20) must take
  both of its packages from the Comms mount.
- **The repeater list and `refresh_repeaters.py`** are now `sentinel_comms`'s own, and are gone from here. Pinned apps keep the
  unused copies until the next tag.
- **The receiver retry:** Comms tries a chosen APRS SDR again every minute while its last start failed. It differs from Sea's: the
  radio hub has no `hub.decode.aprs.status`, so Comms retries after a *failed start*, not whenever decoding has stopped.
- **For step 17: show `receiverError`.** `GET /api/comms/aprs/stations` now gives the reason a start failed, or null. The Comms map
  ignores it, so while the radio is away it looks empty with no explanation. Add it to `CommsSourceNotice.vue`.
- **`python -m sentinel_meshcore`** starts a server on `127.0.0.1:8000` whatever arguments it gets (even `--help`), which takes the
  local requests of a running SDR Manager. Set `MESHCORE_PORT`.
- **Checked** with `sentinel run app` and a generated APRS signal: with the pretend radio off, the reason was given; after it was
  switched on, decoding started by itself and two made-up stations arrived with the right positions. Repeaters and the mesh
  status answer. A clean clone installs, passes its checks and runs `sentinel dev`.
- **Not checked:** a real dongle, a KISS TNC, a MeshCore radio or broker, Linux, and running `refresh_repeaters.py`, which
  downloads from ukrepeater.net.
- **Tests:** 1,241 pass: the 1,227 moved from Sentinel, three of them adapted to the retry, and 14 new ones for the retry.

## What step 17 left behind
- **`~/code/sentinel-comms`**, on `v0.1.2`: the whole app is on `feat/comms-web-app`. No platform code changed.
- **`receiverError` on the map:** `CommsSourceNotice.vue` says why the APRS SDR could not be started, beside any KISS TNC problem. It
  clears by itself when the minute retry works.
- **Listening:** without the SDR section, repeater frequencies are plain text, with no tune or save buttons.
- **MeshCore:** `meshcore/frontend` is an npm workspace beside `section/frontend`, with its own lint, type check and tests.
- **For step 20:** the Comms parts of the set-aside MapSidebar and SettingsPanel unit specs were not taken. The browser specs and
  `commsSidebarFilter.spec.ts` cover most of them.
- **Checked** on Linux: a clean clone builds the committed `spa-dist/` exactly, and `install.sh --no-system --no-service` builds
  everything. The app, SDR Manager (simulated dongles) and APRS decoder then run. With a pretend `rtl_tcp`, the notice came and went.
- **Checked on a Mac:** it installs as a service, the page loads, and uninstall removes the service.
- **Not checked:** service restart and update; installing as a service on Linux; a real dongle, KISS TNC, MeshCore radio or broker;
  EXPORT ALL; downloading map tiles; beside the baseline.
- **Tests:** both web packages are held to 100% coverage. 1,390 Comms and 714 MeshCore web tests, 1,241 backend tests and 51 browser
  specs pass, and CI is green.

## What step 18 left behind
- **`sentinel-sdr`**, on `v0.1.2`: `main` holds the filtered history (208 commits, only `section/`) and the backend, with
  no feature branch. No platform code changed.
- **The repo is public,** like the other apps.
- **The `isolate_sdr_data_files` fixture** is back, in the app's `conftest.py`. The suite (step 20) needs it too.
- **`sdr_bandplan.json`** is SDR's but still lives in the platform's `backend/data/`.
- **Voice** is in the manifest's `decoders`, but `install.sh` only builds it by name.
- **Checked** on Linux with `sentinel run app` and a pretend `rtl_tcp` radio sending a known byte pattern: spectrum arrives, a
  recording's WAV comes back identical, and its raw IQ (3 seconds at 2.048 MS/s) has no gap. Both files go when the
  recording is deleted. Saved frequencies and radios survive a restart.
- **Not checked:** a real dongle, macOS, voice, APRS and AIS decoding, and `install.sh`, which needs `spa-dist/` (step 19).
- **Tests:** 188 pass: the 168 moved with the section, 17 set aside in the platform, and 3 for the app's own `conftest.py`.

## What step 19 left behind
- **`sentinel-sdr`**, on `v0.1.2`: the whole app is on `feat/sdr-web-app`. No platform code changed.
- **The old `radio` capability is gone.** SDR provides `listening` (`listeningCapability.ts`) and takes radios, reservations and
  decoders from `receivers`. Its own copies of the device settings and host code, which step 8b moved here, are deleted.
- **EXPORT ALL** includes `sdr_frequencies.json` and `sdr_bandplan.json` (`configExports.ts`).
- **`sigplot` in the lock:** npm ignores the `sigplot` override unless its entries are already in `package-lock.json`, and then adds
  about 280 packages. Copy those entries from the baseline's lock before running `npm install`. The suite needs this too.
- **For step 20:** the `parity-sdr-persistence` browser spec now crosses only this app's own pages. The suite needs the original, which crosses sections.
- **Open question:** the manifest lists `aprs` and `ais`, as planned, so an install builds Direwolf and runs both decoders. This app
  has no screen that uses them: their pickers are in Comms and Sea.
- **Checked** on a Mac on the real backend, with a pretend `rtl_tcp` sending a 1 kHz FM tone: spectrum, waterfall, the right tone in the audio, a
  recording, a saved frequency, EXPORT ALL, audio carrying on while Settings is open, and phone width.
- **Checked on a Mac** beside the running Sentinel: install, `doctor`, restart, update with a moved pin, and uninstall. Sentinel kept its process
  ids. A clean clone builds the committed `spa-dist/` exactly.
- **Not checked:** a real dongle, the voice decoder, installing on Linux, using another app's SDR Manager, the
  `/usr/local/bin/sentinel-sdr` command, and the live app beside the baseline.
- **Tests:** The web package is held to 100% coverage. 2,486 web tests, 188 backend tests and 37 browser specs pass.

## What step 20 left behind
- **`~/code/sentinel-suite`**, on `v0.1.2`: `main` holds only the licence files; the app is on `feat/suite`. No platform or section code changed.
- **Pins:** Air, Space, Sea and Comms at their `main`. SDR is at `c5c0787`, the tip of `feat/sdr-web-app`: merge that PR with a merge
  commit, not a squash, or the pin points at a commit no branch holds.
- **Goldens:** the settings, config export, database, route and WebSocket goldens are Sentinel's, unchanged. The API schema differs in three
  descriptions, all from earlier steps (listed in the suite's `CLAUDE.md`). The access matrix's rows match Sentinel's.
- **The access matrix** is written by the suite's own `scripts/api_access_matrix.py`, on top of the platform's `guard_policy_artifacts`.
- **The sections' own tests can't run in the suite:** pytest loads each section's root `conftest.py`, which looks for its own platform submodule.
  Run once from a copy, all 1,946 passed against the composed app (6 skipped, as in Space).
- **`shell_tests/`** holds the shell's unit specs that need real sections, run with the shell's Vite config. Two were adapted to step 8b:
  Settings › SDR stays when the SDR section is off, and its Radios card is the radio hub's.
- **Step 21 must add** `playwright.config.ts`, the `test:e2e` script and the CI job. The Playwright packages are already installed.
- **Versions:** every Python and npm package matches the baseline's. A new `uv.lock` took newer `sgp4`, `meshcore` and `pycryptodome`: check these after
  relocking.
- **Checked** on a Mac with `sentinel dev`: all five sections and every Settings page open at desktop and phone widths, with no errors, failed
  requests or requests to other hosts. A clean clone passes every check and builds the committed `spa-dist/` exactly.
- **Not checked:** `install.sh`, any radio or decoder, real map tiles, satellites, Linux, and beside the baseline.
- **Tests:** 73 backend and 196 shell specs pass.

## What step 21 left behind
- **`~/code/sentinel-suite`**, on `feat/suite-e2e`, still on `v0.1.2`. No platform or section code changed, and no pin moved: SDR's is on its `main` now.
- **`e2e/`** holds the set-aside browser specs and the original `parity-sdr-persistence`, against `spa-dist/` on port 4160. They cover SDR audio
  surviving navigation, notification click-through and one section down. Only imports, comments, a type and one page title (`SENTINEL SUITE`) changed.
- **Copied from SDR:** `e2e/support/demoSdr.ts` and `sdrPlayback.ts`, because SDR's own import its platform submodule, which is empty in the suite.
- **`e2e-fullstack/`** holds the original `fullstack-smoke`, `section-deployment`, `front-door-smoke` and `sdr-manager-deployment`. The last two were
  not on the set-aside list, but had lost their section tests here. SDR Manager-only mode was left out: this repo's CI covers it.
- **Two differences from Sentinel's:** the `sections-absent` leg runs Space and SDR, not SDR alone, because an app with one section has no section nav
  (step 8). Settings › SDR is expected wherever the radio hub runs (step 8b).
- **`scripts/ci/native-smoke.sh`** is the suite's own, for Linux only: this repo's has Sentinel's names, ports and folder fixed in it. Making that one read the
  app's manifest would let every app share it.
- **CI:** `native-smoke` runs on `main` and when started by hand, not on PRs.
- **Checked** on Ubuntu 24.04 (arm64) under systemd in a container: `install.sh` with the APRS, AIS and ADS-B decoders, then all four legs. Every spec passed but
  the `/health` one, which only answers the machine itself and was asked from outside the container. It passes on a Mac against the suite run from source.
  All four legs pass on GitHub's x86_64 runners.
- **Not checked:** a real dongle, and installing the suite on a Mac.
- **Tests:** 91 browser specs, 196 shell specs and 111 backend tests pass. New: `app_tests/test_native_smoke.py`, for the smoke script and the CI legs.

## What step 22 found
- **Run on a Mac** (macOS 27, Apple M2) on `v0.1.2`: the suite, Comms and SDR installed from fresh clones beside the running Sentinel. This is the suite's
  first install on a Mac. Every `doctor` passed, no port or service clashed, and each app used Sentinel's SDR Manager instead of installing its own.
- **Sentinel was unchanged:** the same process ids, service files, `sentinel.env`, credentials folders, git state, settings and radios throughout.
- **Sharing one SDR Manager:** the three apps and a copy of Sentinel (the baseline, on 8180) used one simulated SDR Manager on port 8169, with real relays in
  front of a pretend `rtl_tcp`. All four added it through its certificate. A second ADS-B claim is refused and names the holder, a forced one takes over, and
  releasing frees the dongle. Comms and the suite decode APRS from one dongle together, while SDR can watch it but not retune it.
- **Fault, fixed in `sdr-manager-remote`:** a claim only protected a dongle inside the app that made it. Comms could retune a dongle the suite was using for
  ADS-B. Each app now asks its SDR hosts every 5 seconds (`SDR_MANAGER_REMOTE_CLAIMS_REFRESH_S`) who holds the dongles it has as radios, and passes other
  apps' claims to its own hub (`services/foreign_claims.py`). It works with the existing Sentinel's SDR Manager, which already answers that question.
- **What the fix leaves:** an app can still take the tuning in the 5 seconds after another app's claim. The claim gets it back at its next renewal, within 30
  seconds. The existing Sentinel doesn't have the fix, so it can still retune a dongle that one of the new apps has claimed.
- **Checked with the fix** in the trial installs: Comms stays read-only on a claimed dongle, may tune it about 15 seconds after the release, and gives up tuning it already had.
- **Restarts:** restarting or stopping one app leaves the others alone. When SDR Manager stops, every app marks its dongles unavailable; they come back by themselves.
- **The cookie:** `sdr_manager_session` is shared between ports, but harmless: an app without its own SDR Manager doesn't forward `/api/sdr-manager/local/*`.
- **Two folders, one app:** installing an app from a second folder took over the first one's services without a word, and the first folder's command then
  controlled the second install. **Fixed in `v0.1.3`:** `install.sh` and `sentinel install` now refuse, naming the installed copy (`service_control/other_folder.py`).
  A folder that was moved or deleted doesn't count, and `--no-service --no-shim` still builds beside an install. Checked on a Mac with two copies of Space:
  refused from the second folder, reinstalled in place, and reinstalled after moving the folder. Linux installs pass in CI, but the refusal itself was not tried there.
- **Not checked:** a real dongle, Linux, `sentinel logs` on Linux, and Air and Sea as separate installs beside the rest.
- **A trap for tests:** `test_sdr_manager_local_config_import.py` needs port 21234 free.
- **Tests:** `test_sdr_manager_remote_foreign_claims.py` covers the fix, with one more in the host poller's tests. Two test doubles were adapted to it.
  `test_sentinel_app_other_folder.py` and `tests/backend/test_install_script.py` cover the second-folder refusal.

## What the rest of step 22 did
- **`v0.1.3`** holds both step 22 fixes. All six apps are pinned to it, and the suite's section pins are on the same version. No lock file or `spa-dist/` changed.
- **`v1.0.0`** is tagged in every repo. Here it is `v0.1.3` plus documentation, so the apps' `v1.0.0` keep the `v0.1.3` pin.
- **Docs:** this repo's README, set-up and contributing pages described the original Sentinel. They now describe the platform, and `docs/new-app.md` says how to
  move an app to a newer platform.
- **Only installing is refused** from a second folder. `stop`, `uninstall` or `decoders enable` run there still act on the installed services.

## Not checked by the end
- A real dongle with Air, Sea or Comms. SDR was checked with a Nooelec NESDR SMArt v5: listening, recording and a restart.
- A KISS TNC, a MeshCore radio or broker, and the voice decoder.
- Two apps side by side on Linux since step 6's dummy apps, and the second-folder refusal there.
- `--hotspot`.
- **The changelog is still started by hand** (`changelog.yml`): it needs a write deploy key and its `CHANGELOG_DEPLOY_KEY` secret, which only Barry can add.

## Worth knowing
- **Logs:** `sentinel logs` in the existing Sentinel on Linux reads `sentinel-*`, so it also shows the
  other apps' logs. Browsers share the `sdr_manager_session` cookie between ports of one host.
- **Section repos** each bring their own import-linter contract; the originals are in the baseline's `backend/pyproject.toml`.
- **Steps 18 and 20 (SDR, suite):** bring back the `isolate_sdr_data_files` fixture from the baseline's root
  `conftest.py`. Without it, tests can overwrite the SDR seed files.
