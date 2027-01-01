# Sentinel Platform

The shared code behind the Sentinel apps: the backend core, the app shell and its web packages, the radio hub, SDR Manager, the decoders and the installer.

**This is not an app to install.** It holds no section, so on its own it has no maps to show. Pick an app:

| App | What it does | Page |
|---|---|---|
| [Sentinel Air](https://github.com/barrygee/sentinel-air) | Aircraft heard by your own ADS-B receiver | port 8110 |
| [Sentinel Space](https://github.com/barrygee/sentinel-space) | Satellites, their tracks and passes. Needs no radio | port 8120 |
| [Sentinel Sea](https://github.com/barrygee/sentinel-sea) | Ships heard by your own AIS receiver | port 8130 |
| [Sentinel Comms](https://github.com/barrygee/sentinel-comms) | APRS stations, UK repeaters and the MeshCore mesh | port 8140 |
| [Sentinel SDR](https://github.com/barrygee/sentinel-sdr) | Listen, scan and record with an RTL-SDR dongle | port 8150 |
| [Sentinel Suite](https://github.com/barrygee/sentinel) | All five in one app, working together | port 8160 |

They all work off grid, and can run side by side on one computer. The original Sentinel, which they were split from, ran on port 8080 and is now archived as [sentinel-archived](https://github.com/barrygee/sentinel-archived).

## How an app uses it

Each app mounts this repo as a git submodule in its `sentinel/` folder, pinned to a tag. Its `sentinel-app.json` says what the app is called, which ports it uses, and which parts and decoders it runs. Nothing here is copied into an app: to upgrade, an app moves its pin.

- [Make a section app](docs/new-app.md)
- [Installing](docs/native-install.md): every `install.sh` option, and several apps on one computer
- [HTTPS](docs/https.md) · [Operations](docs/operations.md) · [Configuration](docs/configuration.md) · [Request guard](docs/security-guard.md) · [Connecting a MeshCore radio](docs/meshcore-radio.md)

## Development

You need [uv](https://docs.astral.sh/uv/) and Node 24 or 25 with npm 11.

```bash
git clone https://github.com/barrygee/sentinel-platform.git
cd sentinel-platform
npm ci
uv sync --project backend --group decoders
npm run build:spa
```

Build the web app before the backend tests: some of them read it.

| Task | Command |
|---|---|
| Run it, with no sections | `uv run --project backend sentinel dev`, then open http://127.0.0.1:8080 |
| Hot reload for the web app | `npm run dev -w frontend/vue` as well, then open http://localhost:5173 |
| Backend tests | `uv run --project backend pytest` |
| Web tests (100% coverage) | `npm run test:coverage -w frontend/vue`, `npm run web-packages -- test:coverage` |
| Browser and accessibility tests | `npm run test:e2e -w frontend/vue` |

- **Deployment build:** each app builds its own web app and commits it. The build here is only for tests, and is git-ignored.
- **Database:** SQLite. The app creates and updates its tables when it starts, so there is no migration step.
- **Docker:** not used. The apps run directly on the machine, under systemd or launchd.

To try a change in an app, check your branch out in that app's `sentinel/` folder.

More: [Set up for development](docs/development/setup.md) · [Testing](docs/development/testing.md) · [Code map](docs/development/code-map.md) · [How it works](docs/architecture/overview.md) · [Contributing](CONTRIBUTING.md). `docs/split/` records how the original was split.

## Licence

Open source under the [Apache License 2.0](LICENSE). Copyright 2026 Barry Gee ([barrygee](https://github.com/barrygee)) and the Sentinel contributors. Keep the [`NOTICE`](NOTICE) file with any copy you share.

The [`decoder/aprs/`](decoder/aprs/) directory is the one exception: it uses the GPL library aprslib, so it is licensed under the [GNU GPL v3.0 or later](decoder/aprs/LICENSE).

### Third-party software

Sentinel includes and runs software and data made by others, such as readsb, Dire Wolf, librtlsdr, dsd-fme, MapLibre, Vue and the map and satellite data you download. **These are not part of Sentinel** and were not written by its author. Each stays under its own licence, which Sentinel's licence does not cover, and their inclusion does not mean their authors endorse Sentinel. The maps show a short credit for their data in the bottom-right corner. The full list, with licences and the full map credits, is in [`NOTICE`](NOTICE).

### Disclaimer

Sentinel is provided "as is", without warranty of any kind. **You download, install and use it entirely at your own risk.** The author and contributors are not liable for any damage, data loss, equipment fault, legal consequence or other harm arising from its use (Apache License 2.0, sections 7 and 8).

Positions and data shown may be delayed, inaccurate or incomplete. **Do not use Sentinel for navigation, air traffic, collision avoidance or any safety-of-life purpose.**

You are solely responsible for making sure your use of radio receivers and decoders follows the laws where you are. In the UK this includes the Wireless Telegraphy Act 2006, which restricts listening to, and passing on, messages you are not authorised to receive.
