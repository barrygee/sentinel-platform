# Make a section app

How to turn one section of Sentinel into an app of its own on this platform. `sentinel-space` was made this way and is the one to copy from. Below, `<id>` is the section's id, such as `air`.

**Before you start:** read the section's rows in [set-aside tests](split/set-aside.md) and the "For the web steps" notes in the [handoff](split/HANDOFF.md). `~/code/Sentinel` is read-only: work from clones.

## 1. The repo and its history

```bash
git clone --no-local --single-branch ~/code/sentinel-split/baseline sentinel-<id>
cd sentinel-<id>
git tag -d v0.1.0
uvx git-filter-repo --force --path services/sections/<id>/ --path-rename services/sections/<id>/:section/
git branch -m main
```

1. Check the history for secrets: the repo will be public.
2. Create `barrygee/sentinel-<id>` on GitHub and push `main`. Do the rest on a feature branch.
3. Mount the platform at its newest tag, by its HTTPS address, so that installs and CI need no login:

```bash
git submodule add https://github.com/barrygee/sentinel-platform.git sentinel
git -C sentinel checkout <tag>
```

## 2. The manifest

`sentinel-app.json` names the app and says what it runs. `services/app/backend/sentinel_app/app_identity.py` describes every key. The id `sentinel` is taken: it gives the app with every section the plain `sentinel` command.

To rename an app later, change its `id` and list the old one in `formerIds`. The next `update` or `install.sh` then replaces the services and command it had under the old name, and keeps its data, settings and decoders.

| App | `portBase` | `components` | `decoders` |
|---|---|---|---|
| Air | 8110 | `air`, `radio`, `sdr-manager-remote`, `docs` | `adsb` |
| Space | 8120 | `space`, `docs` | none |
| Sea | 8130 | `sea`, `radio`, `sdr-manager-remote`, `docs` | `ais` |
| Comms | 8140 | `comms`, `radio`, `sdr-manager-remote`, `docs` | `aprs` |
| SDR | 8150 | `sdr`, `radio`, `sdr-manager-remote`, `docs` | `voice`, `aprs`, `ais` |

This computer's SDR Manager is not a component: any app with `radio` gets it, unless another app on the machine already runs it.

## 3. The backend

1. Copy from `sentinel-space`: `pyproject.toml`, `pytest.ini`, `conftest.py`, `app_tests/`, `.gitignore`, `.coveragerc`, `LICENSE`, `NOTICE`, `install.sh` and `CLAUDE.md`. Replace Space's name, paths and routes in them.
2. In `pyproject.toml`, refresh `constraint-dependencies` with the command in its comment. Without the list, newer FastAPI and Starlette make the request guard answer 503.
3. Put the section's own dependencies in `section/backend/pyproject.toml`, locked at the baseline's versions. Delete the section's own `uv.lock`.
4. **If the app has decoders,** add a `decoders` dependency group holding what this repo's `backend/pyproject.toml` has in its own. `install.sh` fails without it.
5. Move the section's import rules from the baseline's `backend/pyproject.toml` into `[tool.importlinter]`.
6. New API routes need a rule in `backend/security/guard-policy.json`, in this repo.

**Check:** `uv sync`, `uv run pytest`, both `ruff` commands, `lint-imports`, and `uv run sentinel dev`.

## 4. The web app

1. Copy from `sentinel-space`: `package.json`, `.npmrc`, `.nvmrc`, `tsconfig.json`, `eslint.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml` and `e2e/`. Give Playwright a port of its own.
2. Keep all the platform workspaces in `package.json`, `sentinel/services/radio/frontend` included: the shell depends on them even in an app with no radio.
3. Make `package-lock.json` from this repo's, so the versions stay the tested ones: put `sentinel/` before each workspace path and link, replace the root entry, then run `npm install`. On a Mac, copy `@emnapi/core` and `@emnapi/runtime` back in afterwards: Linux needs them. An app with the SDR section also needs the `sigplot` override and its lock entries, copied from `sentinel-sdr`: without the entries npm ignores the override.
4. Replace the old `radio` capability: `useReceivers()` for lists of radios and decoders, `useListening()` for tuning and saved frequencies. Hide what tunes or records while `useListening().available` is false.
5. Take the section's set-aside browser specs, and list the app's services in `e2e/support/`.
6. Run `npm run build` and commit `spa-dist/`. An install serves it, and has no Node.

**Check:** `npm run lint`, `npm run typecheck`, `npm run test:coverage`, `npm run test:e2e`, then the section's checklist on the real backend.

## 5. The install

`install.sh` is an unchanged copy of `scripts/install/app-install.sh`. The manifest does the rest, so there is nothing to write, only to check.

Try it from a throwaway clone. It really installs: on a Mac it adds LaunchAgents named `uk.sentinel-<id>.*` to your account, beside any existing Sentinel. `--no-shim` avoids `sudo`; the command is then `.venv/bin/sentinel`.

```bash
mkdir trial && cd trial
git clone --bare <path to sentinel-<id>> origin.git
git clone --branch <branch> origin.git install
cd install
./install.sh --yes --no-shim
.venv/bin/sentinel doctor
.venv/bin/sentinel restart
```

To try an update, publish a commit that moves the platform pin:

```bash
cd ..
git clone --branch <branch> origin.git publisher
cd publisher
git submodule update --init
git -C sentinel checkout <another platform commit>
git commit -am "chore: move the pin"
git push
cd ../install
.venv/bin/sentinel update
```

Check that:

- `doctor` ends `Everything looks right.`, and `/health` answers on `portBase`;
- `/api/app/sections` lists only this app's parts, and the page opens under the app's name;
- `restart` and `update` each give the service a new process id, `git submodule status` shows the new pin, and `data/` and `sentinel.env` are kept;
- a second `update` says `Already up to date`;
- an existing Sentinel's services keep their process ids throughout.

Then remove it with `.venv/bin/sentinel uninstall --yes`, which deletes the trial's data, and delete the `trial` folder.

## 6. The README

Copy `sentinel-space`'s `README.md` and change the name, folder, ports, first settings and what the app does. An app with a radio also needs:

- how to add its radio, and that a dongle serves one app at a time;
- how to use an SDR Manager that another app already runs ([An app that mounts this repo](native-install.md#an-app-that-mounts-this-repo));
- which decoders the install builds, and that the first install takes longer.

Run every command in it from a clean clone before you commit it.

## 7. The in-app guide

Add `docs/getting-started.md`, starting from `sentinel-space`'s. The app shows it at `/getting-started/` in place of this repo's guides, which tell the reader to install the full Sentinel. There is nothing to register or build: a reload shows an edit.

- Keep the shape of [Sentinel's guide](getting-started/full-sentinel.md): one `#` title, numbered `##` steps that each end with **You should see:**, then an **Everyday use** table.
- Use the app's own command, folder and port, and leave out other sections.
- Link by full `https://` address. Relative links and images don't work in the app.

**Check:** open `/getting-started/` from **Settings**. It shows the app's title and no tabs.

## Moving to a newer platform

1. Tag the platform once its change is merged: `vX.Y.Z`.
2. In the app, on a feature branch: `git -C sentinel fetch --tags && git -C sentinel checkout <tag>`.
3. Refresh `constraint-dependencies` in `pyproject.toml` with the command in its comment, then run `uv lock`.
4. If the platform's `package-lock.json` or a workspace changed, run `npm install`, and check the lock file as in step 3 of [the web app](#4-the-web-app).
5. Run `npm run build` and every check, then commit the pin, the lock files and `spa-dist/`.

Move the section apps first, then `sentinel`: its section pins should be on the same platform version as its own.

## Afterwards

Add the app to the tables in this repo's [README](../README.md), above, and in [Ports and services](reference/ports-and-services.md).
