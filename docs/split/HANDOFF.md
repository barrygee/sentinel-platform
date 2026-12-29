# Handoff

- **Done:** step 1 (parity baseline, `parity/README.md`) and step 2 (this repo).
- **Next:** step 3, optional components.
- **Source:** Sentinel `0464f667`, filtered with git-filter-repo. Left out: `services/sections`,
  `services/meshcore`, `frontend/spa-dist` and an old `backend/sentinel.db*`. Commit ids differ from
  Sentinel's. Code the sections had before they moved to `services/` is still in the history.
- **Expected to fail for now:** `uv sync` and `npm ci`, whose lock files still name the section packages.
- **Workflows** run only when started by hand until step 9.

## Step 3 scope
- `services/app/backend/sentinel_app/composition.py`: an ordered table loaded by name, skipping packages
  that aren't installed. Router and lifecycle order must not change.
- Bring `aprs_packet` over from `services/sections/comms/backend/sentinel_comms/` in the baseline clone,
  and update `APRS_PACKET_PARENT` in `sentinel_app/decoders.py`.
- Remove the section packages from `backend/pyproject.toml`, the root `conftest.py` and import-linter;
  move `backend/scripts/refresh_repeaters.py` to Comms later (step 16).
- Done when core, the radio hub and docs start with no section installed.
