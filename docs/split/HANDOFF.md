# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`), step 2 (this repo), step 3 (optional components) and
  step 4 (app root separate from platform root).
- **Next:** step 5, app identity.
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
  platform when it holds `sentinel-app.json`; otherwise the platform is its own app root, as before. Only
  the file's presence is read so far; step 5 reads its contents.
- **App root:** `sentinel.env`, `data/`, `logs/`, `.dev-data/`, `.venv/`, `spa-dist/`.
  **Platform root:** code, `decoder/`, `.native/` (built decoders), `frontend/assets`, `docs/`.
- `backend` cannot import `sentinel_app`, so the launchers pass the web build's folder in
  `SPA_DIST_DIRECTORY`. Unset, it is the platform's `frontend/spa-dist`.
- In the code, `checkout` always means the platform root.
- Checked with a dummy app (own venv, platform cloned into `sentinel/`): the app and SDR Manager start, the
  page and remotes come from the app's `spa-dist`, and nothing is written in the platform folder. The service
  files' paths were only printed, not installed, and no decoder was started.

## Backend tests in this repo
Run `uv run --project backend pytest --continue-on-collection-errors`. Baseline on `main`
after step 4: 5134 pass, 39 fail and 17 files don't import. They need a section, the goldens of the whole app, or `spa-dist`;
step 9 sorts them. One does not: the real ADS-B decoder launch also fails in the baseline on this Mac.

## For later steps
- **Step 6 (installer):** `sentinel update` now runs in the app root, and expects `install.sh` and
  `.native/install-options` there. `install.sh` still uses one checkout for everything.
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

## Step 5 scope
See step 5 in `PLAN.md`. Done when two dummy apps run side by side.
