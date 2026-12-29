# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`), step 2 (this repo), step 3 (optional components),
  step 4 (app root separate from platform root), step 5 (app identity) and step 6 (installer and update).
- **Next:** step 7, web build.
- **Source:** Sentinel `0464f667`, filtered with git-filter-repo. Left out: `services/sections`,
  `services/meshcore`, `frontend/spa-dist` and an old `backend/sentinel.db*`. Commit ids differ from
  Sentinel's. Code the sections had before they moved to `services/` is still in the history.
- **Expected to fail for now:** `npm ci`, whose lock file still names the section packages (step 7).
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

## Backend tests in this repo
Run `uv run --project backend pytest --continue-on-collection-errors`. Baseline on `main`
after step 5: 5218 pass, 39 fail and 17 files don't import. After step 6, on Linux: 5221, 38 and 17. They need a section, the goldens of the whole app, or `spa-dist`;
step 9 sorts them. One does not: the real ADS-B decoder launch also fails in the baseline on this Mac.

## For later steps
- **Step 7 (web build):** Vite's dev proxy still points at 8080, but `sentinel dev` in an app now uses its own web port.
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

## Step 6 scope
See step 6 in `PLAN.md`. Done when a dummy app installs, updates and uninstalls.
