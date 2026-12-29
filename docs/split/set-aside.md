# Tests set aside in step 9

These tests need section code, so they left this repo. Take each one back in the step shown. All of them are in
the history at `17260bbe`, the last commit that had them:

```bash
git show 17260bbe:<path>
```

The copy in the baseline Sentinel (`0464f667`) is the same, apart from what steps 3 to 8b adapted here.
A file marked *partly* is still here with its platform tests; compare the two versions to see what left.

## Stand-ins

The shell's specs now register stand-in sections (`frontend/vue/src/test/standInSections.ts`), and its browser specs use
the shell's own "unavailable" page (`installUnavailableSections` in `e2e/support/mockApi.ts`). The originals, with the
real sections, are for the suite.

## Section steps

| Step | Take |
|---|---|
| 11 (Space web) | `frontend/vue/e2e/space.spec.ts`, `e2e/fixtures/space-*.json`; the Space parts of `MapSidebar.spec.ts` and `settingsCatalogue.spec.ts` in `src/components/shared/` |
| 14 (Air web) | `e2e/air.spec.ts`, `e2e/fixtures/adsb-mil-classification.json`; the Air parts of the same two specs and of `SettingsPanel.spec.ts` |
| 15 (Sea) | `tests/backend/test_routers_ais.py`; `e2e/sea.spec.ts`, `e2e/fixtures/sea-vessels.json`; the Sea parts of the settings specs |
| 16 (Comms backend) | `tests/backend/test_routers_aprs.py`, `test_refresh_repeaters_script.py`, `test_repeater_config_and_seeding.py`; one test each from `test_mesh_brokers.py`, `test_mesh_companion.py` and `test_mesh_choices.py`, comparing core's limits with the mesh package's (*partly*) |
| 17 (Comms web) | `e2e/comms.spec.ts`, `e2e/comms-mesh.spec.ts`, `e2e/fixtures/comms-repeaters.json`; the Comms parts of `MapSidebar.spec.ts` and the settings specs; `src/components/shared/aprsPaletteInvariant.spec.ts` (*partly*: Comms must check its `APRS_BADGE_BACKGROUND` is the same colour) |
| 18 (SDR backend) | From `test_routers_settings.py`: the frequency file tests in `TestConfigUpload`, and `TestSettingCoercionHelpers`; `test_the_iq_capture_copy` in `test_internal_tls_clients.py`; the SDR rows of `test_json_store_data_files.py` (all *partly*) |
| 19 (SDR web) | `e2e/sdr*.spec.ts` except `sdr-host-accordion` and `sdr-manager-only`, with `e2e/sdr-css-cascade.spec.ts-snapshots/`, `e2e/parity-sdr-persistence.spec.ts`, `e2e/support/{demoSdr,fakeSdr,sdrPlayback}.ts` and `e2e/fixtures/sdr-*.json`; the pinned dark theme check in `src/assets/designTokens.spec.ts`; the SDR parts of the settings specs |

`test_modules_lifecycle.py` lost each section's lifecycle tests: take a section's own in its backend step (Space's is done).

## Suite: step 20

- `tests/backend/parity/test_settings_config_shape.py` with its two goldens, and the full versions of the
  `db_schema`, `route_inventory` and `openapi_schema` goldens.
- `tests/backend/test_receiver_startup_no_hang.py` and `test_sdr_decode_events_bus.py` (Sea and Comms together).
- The section order and route order tests of `test_module_manifests.py` and `test_core_app.py`.
- The full `MapSidebar`, `SettingsPanel`, `settingsCatalogue`, `radioIconUsage` and `useNotificationSubscriptions`
  specs, and `sections.spec.ts` registering the five real sections.

## Suite: step 21

- `e2e/sidebar.spec.ts`, `notifications.spec.ts`, `parity-notifications.spec.ts`, `location-marker.spec.ts`,
  `sdr-manager-sites.spec.ts`, `scaffolding.spec.ts` and `sdr-engine-late-mount.spec.ts`.
- The full `e2e/a11y.spec.ts`, `settings.spec.ts`, `settings-routes.spec.ts` (audio playing through Settings) and
  `remote-down.spec.ts` (the other sections still load).
- The full `tests/e2e/fullstack-smoke.spec.ts` and `section-deployment.spec.ts`, and the `native-smoke` legs
  `sections-service`, `sections-absent`, `sdr-absent` and `full-local-mock` of `.github/workflows/ci.yml`.
