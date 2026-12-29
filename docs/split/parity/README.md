# Parity baseline (step 1)

- Source: Sentinel `main` at `0464f667` (2026-12-29), cloned to `../baseline`.
- Method: one `sentinel dev` server for the full app and one per section app (`apps.sh`), each with
  its own data and the same dummy radio ("Parity Radio"). Playwright compared pages, settings
  groups, dropdowns and failed requests. No real SDR was used.
- Re-run: `./start.sh`, then `node probe.cjs && node compare.cjs`, `node groups-probe.cjs`,
  `node comms-aprs-probe.cjs`. Raw results are in `json/`, screenshots in `shots/`.
  `radio-probe.cjs` and `settings-probe.cjs` are superseded: they missed folded groups.

## What already works standalone
Every app starts, lands on its own section, shows only itself in the nav, keeps every group of its
own Settings page and all App Settings groups, and logged no failed requests or console errors.

| App | Settings groups to preserve (control count) |
|---|---|
| Air | Data sources (2), Map (11), Labels (24), Alerts (0 on a fresh install) |
| Space | Data sources (7), Satellite data (2), Filter hover (2) |
| Sea | Data sources (1), Map (4), Labels (7) |
| Comms, MESH page | Companion radio (1), Transmit (3), Channels & scopes (0), MQTT brokers (1), Map & history (14) |
| Comms, APRS and REPEATERS pages | Present; not itemised here. See `services/sections/comms/frontend/src/settings.ts` |
| SDR | Devices (4), SDR options (10), Frequency data (4) |
| All apps | App Settings: General (4), Alerts (1), Name & location (3), Map (9), Access (1), Configuration (2) |

## Gaps to fix in the platform
All but the last two come from one cause: the `radio` capability, the Radios settings card and the
tuning engine live in the SDR section, so they vanish without it.

| # | Gap | Affects | Evidence |
|---|---|---|---|
| G1 | Radio pickers are empty although a radio exists | Sea (AIS SDR), Comms (APRS SDR) | Seen in browser |
| G2 | No Settings > SDR page, so no way to add a radio or SDR host; messages still send the user there | Air, Sea, Comms | Page seen missing; text in `RadioSelect.vue`, `AdsbSdrSourceControl.vue` |
| G3 | AIS/APRS decode cannot be started or stopped from the page | Sea, Comms | Code: `radio.decoders` |
| G4 | Tuning does nothing or only shows "connect an SDR" | Air (`AirFilter`), Sea (port channels), Comms (repeaters), Space (pass auto-tune) | Code: `radio.tune` |
| G5 | Space still announces "Auto-tuning SDR" when nothing tunes, and cannot record a pass | Space | Code: `SatellitePassScheduler.ts:302` |
| G6 | Saving repeater frequencies is unavailable | Comms | Code: `radio.frequencies` |
| G7 | EXPORT ALL fails: two of its three files get the HTML page instead of JSON | Air, Space, Sea, Comms | Endpoints checked; the failure itself is from code |
| G8 | Title, logo and nav still say SENTINEL with a one-item nav | All | Seen in browser |

**Status:** G7 and G8 are fixed (step 8). G1, G2 and G3 are fixed in the platform (step 8b); each section
still has to switch to the new capabilities in its web step. G4, G5 and G6 are hidden in each section's web step.

## Not checked
Mobile widths, HTTPS, live decoding, the local SDR Manager's own cards, and notification click-through.
These belong to each app's step and to the e2e suites.

## Decision on the gaps
Standalone apps only tune a radio for their decoder. G1, G2 and G3 are fixed in the platform.
G4, G5 and G6 are listening features: hidden when the SDR section is absent, unchanged when it is
present. G7 and G8 are fixed in the platform. Space needs no radio.
