"""
tests/backend/test_modules_lifecycle.py

Tests for backend/modules/ — each module's lifecycle hooks (B8), which took
over the startup/shutdown sequence that used to live inline in
core's lifespan (backend/core/app.py).

The order inside each hook is behaviour (e.g. prune stale settings before the
seeders, release SDR Manager pollers before tearing down broadcasters), so each
hook is checked against recorders patched in where the module looks them up.
"""

import logging
from typing import Any

import pytest

from backend.modules import core
from sentinel_radio import module as radio_hub

from tests.in_process_app import IN_PROCESS_LIFECYCLES


def recorder(calls: list[str], name: str, *, is_async: bool = True) -> Any:
    if is_async:

        async def record_async(*args: Any, **kwargs: Any) -> None:
            calls.append(name)

        return record_async

    def record(*args: Any, **kwargs: Any) -> None:
        calls.append(name)

    return record


class TestModuleOrder:
    def test_modules_run_core_first_then_the_radio_hub(self):
        # prepare: core's schema/settings before other seeders; start: the
        # config file sync (core) before anything resumes radios.
        assert [module.name for module in IN_PROCESS_LIFECYCLES] == [
            "loop-lag",
            "core",
            "radio",
            "sdr-manager-remote",
        ]


class TestCoreModule:
    async def test_prepare_builds_schema_and_settings_in_order(self, monkeypatch):
        calls: list[str] = []
        for name in (
            "create_tables",
            "migrate_sdr_radios_to_settings",
            "migrate_renamed_namespaces",
            "prune_removed_settings",
            "seed_default_settings",
        ):
            monkeypatch.setattr(core, name, recorder(calls, name))

        await core.lifecycle.prepare()

        assert calls == [
            "create_tables",
            "migrate_sdr_radios_to_settings",
            "migrate_renamed_namespaces",
            "prune_removed_settings",
            "seed_default_settings",
        ]

    async def test_start_syncs_the_config_file_before_the_offline_map_runner(
        self, monkeypatch
    ):
        calls: list[str] = []
        monkeypatch.setattr(
            core.app_config_file.sync, "start", recorder(calls, "config.start")
        )
        monkeypatch.setattr(
            core.offline_map_job_runner, "start", recorder(calls, "offline.start")
        )

        await core.lifecycle.start()

        assert calls == ["config.start", "offline.start"]

    async def test_stop_stops_the_offline_runner_then_the_config_file_sync(
        self, monkeypatch
    ):
        calls: list[str] = []
        monkeypatch.setattr(
            core.app_config_file.sync, "stop", recorder(calls, "config.stop")
        )
        monkeypatch.setattr(
            core.offline_map_job_runner, "stop", recorder(calls, "offline.stop")
        )

        await core.lifecycle.stop()

        assert calls == ["offline.stop", "config.stop"]

    def test_wake_wakes_the_offline_map_runner_and_ends_alert_streams(
        self, monkeypatch
    ):
        calls: list[str] = []
        monkeypatch.setattr(
            core.offline_map_job_runner,
            "wake",
            recorder(calls, "offline.wake", is_async=False),
        )
        monkeypatch.setattr(
            core.notifications.streams,
            "wake",
            recorder(calls, "streams.wake", is_async=False),
        )
        core.lifecycle.wake()
        assert calls == ["offline.wake", "streams.wake"]

    async def test_start_reopens_alert_streams_closed_by_a_previous_wake(
        self, monkeypatch
    ):
        for name in ("start",):
            monkeypatch.setattr(core.app_config_file.sync, name, recorder([], name))
            monkeypatch.setattr(core.offline_map_job_runner, name, recorder([], name))
        monkeypatch.setattr(
            core.registry, "start", recorder([], "registry", is_async=False)
        )
        core.notifications.streams.wake()
        await core.lifecycle.start()
        assert core.notifications.streams._closing is False

    @pytest.mark.parametrize("mode", ["full", "sdr-manager-local-only"])
    async def test_start_logs_the_mode_core_runs_in(self, monkeypatch, caplog, mode):
        monkeypatch.setattr(core.settings, "sentinel_mode", mode)
        monkeypatch.setattr(core.app_config_file.sync, "start", recorder([], "config"))
        monkeypatch.setattr(
            core.offline_map_job_runner, "start", recorder([], "offline")
        )
        monkeypatch.setattr(
            core.registry, "start", recorder([], "registry", is_async=False)
        )

        with caplog.at_level(logging.INFO, logger="backend.modules.core"):
            await core.lifecycle.start()

        assert f"core: starting in {mode} mode" in caplog.messages


class TestRadioHubModule:
    async def test_start_resumes_decodes(self, monkeypatch):
        calls: list[str] = []
        monkeypatch.setattr(
            radio_hub.decode_router, "resume_persisted_aprs", recorder(calls, "aprs")
        )
        monkeypatch.setattr(
            radio_hub.decode_router, "resume_persisted_ais", recorder(calls, "ais")
        )

        await radio_hub.lifecycle.start()

        assert calls == ["aprs", "ais"]

    async def test_stop_stops_decoders_then_broadcasters(self, monkeypatch):
        calls: list[str] = []
        monkeypatch.setattr(
            radio_hub.sdr_decode_service,
            "shutdown_all_decoders",
            recorder(calls, "decoders"),
        )
        monkeypatch.setattr(
            radio_hub.sdr_service, "shutdown_all", recorder(calls, "broadcasters")
        )

        await radio_hub.lifecycle.stop()

        assert calls == ["decoders", "broadcasters"]

    def test_wake_wakes_subscribers_and_decoders(self, monkeypatch):
        calls: list[str] = []
        monkeypatch.setattr(
            radio_hub.sdr_service,
            "wake_all_subscribers",
            recorder(calls, "subscribers", is_async=False),
        )
        monkeypatch.setattr(
            radio_hub.sdr_decode_service,
            "wake_all_decoders",
            recorder(calls, "decoders", is_async=False),
        )

        radio_hub.lifecycle.wake()

        assert calls == ["subscribers", "decoders"]
