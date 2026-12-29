# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`), step 2 (this repo) and step 3 (optional components).
- **Next:** step 4, separate the app root from the platform root.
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

## Backend tests in this repo
Run `uv run --project backend pytest --continue-on-collection-errors`. Result after step 3: 5060 pass,
39 fail and 18 files don't import. They need a section, the goldens of the whole app, or `spa-dist`;
step 9 sorts them. One does not: the real ADS-B decoder launch also fails in the baseline on this Mac.

## For later steps
- **Section repos** must declare the dependencies removed here: `sgp4` (Space); `cryptography`,
  `aiomqtt` and `meshcore` (Comms, for MeshCore). Each also brings its own import-linter contract; the
  originals are in the baseline's `backend/pyproject.toml`.
- **Step 16 (Comms):** delete `sentinel_comms/aprs_packet` and import `backend.platform.aprs_packet`.
  Take `backend/scripts/refresh_repeaters.py`, its test and its import-linter exception.
- **Steps 18 and 20 (SDR, suite):** bring back the `isolate_sdr_data_files` fixture from the baseline's root
  `conftest.py`. Without it, tests can overwrite the SDR seed files.

## Step 4 scope
See step 4 in `PLAN.md`. Done when the app starts from a dummy parent folder.
