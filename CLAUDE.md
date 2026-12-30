# CLAUDE.md

`sentinel-platform` is the shared code behind the standalone Sentinel section apps (`sentinel-air`,
`-space`, `-sea`, `-comms`, `-sdr`) and `sentinel-suite`, which runs them all together. Each app mounts
this repo as a git submodule at `sentinel/`. It holds no section code.

**Status: the split out of Sentinel is finished.** `docs/split/PLAN.md` and `docs/split/HANDOFF.md` record how it was done
and what was not checked. After changing anything the apps use, tag this repo, then move each app's pin (`docs/new-app.md`).

## Rules
- `~/code/Sentinel` is the original app and is **read-only**. Never edit it or push to its remote. The
  reference clone is `~/code/sentinel-split/baseline`.
- Send test output to a file and read only the failures.
- Nothing here may import a section (`sentinel_air`, `@sentinel/section-*` and so on).
- Standalone apps tune a radio only for their decoder. Listening features belong to the SDR section.
- Feature branches, Conventional Commits, PRs. No tests until the owner confirms at push time.

## Two roots
The **platform root** is this repo; the **app root** is the folder above it when that holds
`sentinel-app.json`, else this repo itself. Data, `sentinel.env`, logs, venv and `spa-dist` belong to the
app root. Never work either out by hand: use `sentinel_app.native_paths.installation_roots()`.

The manifest also sets the app's command, service names and ports. Never hard-code `sentinel`, 8080 and so on in
runtime code: use `sentinel_app.app_identity.app_identity()`. The web build's equivalent of both is
`readAppLayout()` in `platform/web/config/appLayout.ts`.

## Where things are
| Path | What |
|---|---|
| `backend/` | Core and shared Python (`backend.platform`, settings, registry, request guard) |
| `platform/web/` | `@sentinel/ui`, `shell-api`, `map-kit`, `web-config` |
| `frontend/vue`, `frontend/assets` | App shell; fonts, sprites, basemap styles |
| `services/app` | Composer, `sentinel` command, service units |
| `services/radio`, `services/sdr-manager-*`, `services/docs` | Radio hub (backend and the `@sentinel/radio` web package), SDR Managers, in-app guide |
| `decoder/`, `scripts/install/`, `install.sh` | Decoders and installer |

`docs/new-app.md` is the recipe for making a section app. `docs/split/original-sentinel-guide.md` is Sentinel's full guide (about 60 KB). Search it for the part
you need rather than reading it whole.
