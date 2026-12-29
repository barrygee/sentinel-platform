# Split Sentinel into standalone section apps plus a shared platform

## Context

Sentinel (`~/code/Sentinel`, public) holds five main sections: Air, Space, Sea, Comms and SDR. The goal is one public repo per section, each a **complete standalone app** with its own settings, controls, UI, styles and functionality. Shared code lives in one repo they all import, and the sections must still work together as they do now. **The existing Sentinel repo is not changed.**

(The session was opened in `contract-scout`; you confirmed the work is for Sentinel. Nothing here touches contract-scout.)

What makes this practical:
- No section imports another. Python boundaries are enforced by import-linter; the web packages use only `@sentinel/{ui,shell-api,map-kit,web-config}` (Comms also uses `@sentinel/meshcore`).
- Sentinel already runs with a subset of parts (`SENTINEL_COMPONENTS`), and CI tests an SDR-only install.
- Sections reach radios and decoders only through the in-process bus (`hub.decode.*`, `hub.iq-capture.*`, `sdr-manager.remote.*`), so a standalone app needs the radio hub alongside it, not another section.

What blocks it today:
- `sentinel_app/composition.py` and `frontend/vue/src/shell/sections.ts` import every section by name.
- Many paths assume one checkout (`parents[N]`).
- Ports, service names and the `sentinel` command are fixed, so two apps would collide.
- The APRS decoder borrows `aprs_packet` from inside Comms.

## Status (2026-12-29)
- **Step 1 done.** Baseline is Sentinel `0464f667`; findings are in `~/code/sentinel-split/parity/README.md`.
- **Steps 2 to 10 done.** Next is 11. Details are in `docs/split/HANDOFF.md`.
- **Decision (visibility, 2026-12-29):** the new repos are public, not private as first planned: GitHub Actions is free for public repos. Check a filtered history for secrets before publishing it.
- **Decision (platforms):** the apps must work on macOS as well as Linux, and on Windows later if possible. So nothing may depend on Linux-only setup such as one user account per app. Windows itself is not in this plan.
- `fix/mesh-solid-ground` has been merged, so nothing is waiting on it.
- **Decision (radio scope):** a standalone app only needs its radio tuned to the right frequency for its decoder. Listening features (tune buttons, satellite auto-tune and recording, saved repeater frequencies) work only where the SDR section is present: `sentinel-sdr` and `sentinel-suite`.
  - Split today's `radio` capability in two. **Receivers** (list, add and edit radios and SDR hosts; start, stop and read decoders) moves to `sentinel-platform`. **Listening** (tune, restore, saved frequencies, audio) stays in the SDR section.
  - The platform provides the Radios settings page whenever the radio hub runs. The SDR section adds its own options and frequency cards to it.
  - Without the listening capability, sections **hide** those controls and messages; the code stays, so the suite keeps them.
  - Air, Sea and Comms run the hub, SDR Manager and their own decoder. Space runs no radio parts, so it still goes first.
  - New **step 8b** (about 70k tokens): make this split in the platform. Each section's hiding work belongs to its own web step (11, 14, 15, 17); step 19 adapts SDR.

## Target: 7 new public repos

| Repo | Contents | Parts it runs | Decoders |
|---|---|---|---|
| `sentinel-platform` | Everything shared: `backend/`, `platform/web/*`, app shell (`frontend/vue`), assets, radio hub, both SDR Managers, docs service, composer/CLI, `decoder/`, installer | – | all, built on request |
| `sentinel-air` | Air | air, radio, SDR Manager, docs | adsb |
| `sentinel-space` | Space | space, docs | none |
| `sentinel-sea` | Sea | sea, radio, SDR Manager, docs | ais |
| `sentinel-comms` | Comms + MeshCore | comms, radio, SDR Manager, docs | aprs |
| `sentinel-sdr` | SDR | sdr, radio, SDR Manager, docs | voice (opt-in), aprs, ais |
| `sentinel-suite` | No section code; mounts all five | everything, as Sentinel does now | all |

Step 1 confirms the "parts" column before anything is built.

`sentinel-suite` is my reading of "still work together" combined with "existing repo unchanged": the combined app needs somewhere to live that isn't the old repo.

### Layout of a section app
```
sentinel-air/
  sentinel/            submodule -> sentinel-platform, pinned to a tag
  section/backend/     sentinel_air + tests      (was services/sections/air/backend)
  section/frontend/    @sentinel/section-air     (was services/sections/air/frontend)
  e2e/                 this section's Playwright specs
  sentinel-app.json    id, title, components, decoders, port base
  pyproject.toml, uv.lock, package.json, package-lock.json
  spa-dist/            committed build, so installing needs no Node
  install.sh           thin wrapper around sentinel/install.sh
```
The suite mounts section repos at `sections/<id>/` and initialises only top-level submodules, so exactly one platform copy is used.

### How apps get decoders and other shared functionality
- An app lists what it needs in `sentinel-app.json`. The platform composer loads only those components, and the installer builds only those decoders.
- Shared code is never copied into a section repo. An app upgrades by moving its submodule pin.

### Running several apps on one machine
- Each app gets its own service names, command (`sentinel-air`), data folder and port block: air 8110, space 8120, sea 8130, comms 8140, sdr 8150, suite 8160. Existing Sentinel keeps 8080.
- Only one SDR Manager runs per machine. Later apps connect to it as a host. A dongle still serves one app at a time, using the existing reservations.

## Rules for every step
- **Budget: under 100k tokens, aiming for 60k or less.** Estimates below come from file sizes and are not measured. One step = one new session, started in the new repo so Sentinel's large `CLAUDE.md` is not loaded.
- Move files with git, never by reading them. Send test output to a file and read only the failures. At about 80k, commit, write `docs/split/HANDOFF.md` and stop.
- `~/code/Sentinel` is **read-only**: work from fresh clones and never push to its remote.
- After the first history import, use feature branches, Conventional Commits and PRs, with no tooling footer in PR bodies.
- Existing tests move with their code. **New tests are written only after you say yes at push time**; the 100% web coverage gate will fail without them, so expect that question.
- Each step ends with its check passing and a paste-ready command for the next session.

## Steps

### Phase A: baseline and platform
| # | Step | Done when | Est. |
|---|---|---|---|
| 1 | **Parity baseline.** Clone Sentinel at a recorded commit. Run it once per app with `SENTINEL_COMPONENTS` set as in the table. List each section's settings, controls, panels and API routes, and anything lost when the other sections are absent. | One checklist per section, with gaps marked "fix in platform" | 60k |
| 2 | **Create `sentinel-platform`.** In a fresh clone run `uvx git-filter-repo`, dropping `services/sections`, `services/meshcore` and `frontend/spa-dist`. Add a short `CLAUDE.md` and the checklists; keep `LICENSE` and `NOTICE`. `gh repo create barrygee/sentinel-platform --private`, then push. | Private repo exists with history | 25k |
| 3 | **Optional components.** Make `composition.py` load an ordered table by name and skip packages that aren't installed, keeping router and lifecycle order. Move `aprs_packet` out of Comms into the platform. Take section packages out of `backend/pyproject.toml`. | Core + hub + docs start with no section installed | 60k |
| 4 | **Separate app root from platform root** in `native_paths.py`, `launcher.py`, `decoders.py`, `core/app_sections.py`, `platform/remote_files.py`, `sentinel_docs/library.py` and SDR Manager's `native.py`. Data, env, venv and `spa-dist` belong to the app; code, decoders and assets to the platform. | App starts from a dummy parent folder | 60k |
| 5 | **App identity.** Read `sentinel-app.json` for ports (including the loopback decoder ports), unit names, command name and data folder. Update `service_units/`, `listeners.py`, `cli.py` and `doctor.py`. | Two dummy apps run side by side | 65k |
| 6 | **Installer and update.** `install.sh` takes the app root, initialises submodules, builds only the listed decoders and reuses an existing SDR Manager. `update_command.py` also updates submodules. | Dummy app installs, updates and uninstalls | 60k |
| 7 | **Web build.** Replace the fixed list in `shell/sections.ts` with one generated from the app manifest. Make `federation.ts` and `vite.ts` paths and output folder configurable. | Shell builds with zero and one section | 65k |
| 8 | **Single-section shell.** Fix the step 1 gaps: section navigation, title and icon, default section, `ExportAllControl` calling SDR endpoints, and radio settings when the SDR section is absent. | Each "fix in platform" item is ticked | 70k |
| 9 | **Platform tests and CI.** Keep platform tests here; set aside those needing several sections for step 20. Trim CI. Tag `v0.1.0`. | All gates pass | 70k |

### Phase B: section apps
Space goes first because it needs no radio. It proves the layout, and its scaffolding is reused for the rest.

| # | Step | Done when | Est. |
|---|---|---|---|
| 10 | **Space repo + backend.** Filter history to `services/sections/space` -> `section/`, create the public repo, add the submodule, manifest, `pyproject.toml` and test setup | Backend tests and lint pass | 55k |
| 11 | **Space web app.** Workspace, build, `spa-dist`, its e2e and accessibility specs, CI | Runs alone in a browser; checklist passes | 65k |
| 12 | **Space native install** and README. Record the recipe in the platform's `docs/new-app.md` | Installs, restarts and updates | 40k |
| 13 | **Air repo + backend**, with hub, SDR Manager and ADS-B decoder | Backend passes; simulated ADS-B reaches the API | 60k |
| 14 | **Air web app, install, CI** | Checklist passes | 70k |
| 15 | **Sea**, complete, with AIS decoder (smallest section) | Checklist passes | 75k |
| 16 | **Comms repo + backend**, including MeshCore and `refresh_repeaters.py` | Backend passes | 65k |
| 17 | **Comms web app, install, CI**, including the mesh specs | Checklist passes | 75k |
| 18 | **SDR repo + backend**, with recordings and IQ capture | Backend passes | 60k |
| 19 | **SDR web app, install, CI.** Largest frontend (about 2.3 MB with specs). If e2e fixes run long, move install and CI to step 19b | Audio, waterfall, recording and checklist pass | 85k |

### Phase C: together
| # | Step | Done when | Est. |
|---|---|---|---|
| 20 | **Create `sentinel-suite`** (public): mount platform + five sections, build, and add the tests set aside in step 9, including the route and settings goldens | Goldens match Sentinel's, apart from intended differences | 75k |
| 21 | **Suite e2e and native smoke CI**, including cross-section behaviour: SDR audio surviving navigation, notification click-through, one section down | All pass | 75k |
| 22 | **Side by side**: suite, two section apps and existing Sentinel on one machine sharing one SDR Manager. Finish the docs and tag every repo `v1.0.0` | No port, data or service clashes | 50k |

Steps 13-14, 15, 16-17 and 18-19 are independent once step 12 is done, so they can run in parallel sessions.

## What you will need to do
- **Tokens:** create a read-only GitHub token covering the new repos. Add it as a CI secret in each repo, and set up Git access on each machine you install on (including the Pi). I can't create or enter tokens for you.
- **Before step 1:** decide whether to merge `fix/mesh-solid-ground`. Its worktree (`~/code/Sentinel-mesh-area`) has uncommitted Comms theme changes, which would otherwise miss the split.

## Trade-offs to know about
- **Two copies of the code.** Later changes to the old Sentinel won't reach the new repos. I suggest freezing feature work there once step 2 starts; anything urgent is ported by hand.
- **Some section changes need two PRs.** The request guard's rules (`guard-policy.json`) and the service access table stay in the platform, so a new endpoint in Air also needs a platform change.
- **The code is already public.** Existing Sentinel's history still shows it, so the private repos protect only new work.
- **CI minutes.** Private repos use your GitHub Actions allowance, so the native install smoke runs on `main` and on demand, not on every PR.

## Verification
- **Each app alone:** install from a fresh clone, open its port, work through its step 1 checklist, and compare screenshots with Sentinel at desktop and phone widths. Run its backend, web, e2e and accessibility suites.
- **Radio features:** use SDR Manager's simulated dongles and the stub decoder in CI, then one real-dongle check each for Air, Sea, Comms and SDR.
- **Together:** the suite passes Sentinel's own route, settings and WebSocket goldens and the full-stack e2e specs.
- **Sentinel unchanged:** `git -C ~/code/Sentinel status` and its remote branches match the state recorded in step 1.
