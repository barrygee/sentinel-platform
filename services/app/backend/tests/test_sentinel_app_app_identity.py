"""The app's identity from `sentinel-app.json`, and that every name and port follows it.

Several apps share a machine, so a name or port that ignored the manifest
would clash with another app's or with an existing Sentinel's.
"""

from __future__ import annotations

import json
import plistlib
from dataclasses import astuple
from pathlib import Path
from typing import Any

import pytest

from sentinel_app import cli, guard_command, native_paths, service_commands
from sentinel_app.app_identity import (
    STANDALONE_IDENTITY,
    AppIdentity,
    AppManifestError,
    AppPorts,
    app_identity,
    read_app_identity,
)
from sentinel_app.decoders import fixed_decoder_environment
from sentinel_app.doctor import build_doctor_context, doctor_checks
from sentinel_app.launcher import default_environment, native_environment
from sentinel_app.native_paths import APP_MANIFEST_FILE_NAME, default_paths
from sentinel_app.service_control.commands import CommandResult
from sentinel_app.service_control.installation import ensure_env_file
from sentinel_app.service_control.launchd_control import LaunchdControl
from sentinel_app.service_control.systemd_control import SystemdControl
from sentinel_app.service_units.launchd import launch_agent_label, launch_agents
from sentinel_app.service_units.layout import ServiceLayout
from sentinel_app.service_units.systemd import UnitNames, systemd_units, target_unit
from sentinel_app.transmit_login_reset import reset_transmit_login

MANIFEST: dict[str, Any] = {
    "id": "air",
    "title": "Sentinel Air",
    "portBase": 8110,
    "components": ["air", "radio"],
}
AIR = AppIdentity(
    title="Sentinel Air", command="sentinel-air", ports=AppPorts.in_block(8110), components="air,radio", decoders=()
)


@pytest.fixture
def manifest_file(tmp_path: Path) -> Path:
    return tmp_path / "sentinel-air" / APP_MANIFEST_FILE_NAME


@pytest.fixture
def platform_root(manifest_file: Path) -> Path:
    """The platform mounted in the Air app, whose manifest is `MANIFEST`."""
    platform = manifest_file.parent / "sentinel"
    platform.mkdir(parents=True)
    manifest_file.write_text(json.dumps(MANIFEST))
    return platform


@pytest.fixture
def installed_in_air(platform_root: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """This package behaves as if it were installed from the platform the Air app mounts."""
    monkeypatch.setattr(native_paths, "installed_checkout", lambda: platform_root)


def write_manifest(manifest_file: Path, **changes: Any) -> Path:
    manifest_file.parent.mkdir(parents=True, exist_ok=True)
    manifest_file.write_text(json.dumps({**MANIFEST, **changes}))
    return manifest_file


class TestAppPorts:
    def test_a_block_gives_every_listener_its_own_port_inside_it(self) -> None:
        ports = AppPorts.in_block(8110)

        assert (ports.web, ports.service, ports.https, ports.adsb_decoder) == (8110, 8111, 8112, 8113)
        assert (ports.voice_pcm, ports.voice_audio_udp) == (8114, 8115)
        assert (ports.aprs_pcm, ports.ais_pcm, ports.stub_pcm) == (8116, 8117, 8118)

    def test_neighbouring_blocks_never_overlap(self) -> None:
        assert not set(astuple(AppPorts.in_block(8110))) & set(astuple(AppPorts.in_block(8120)))

    def test_a_standalone_sentinel_keeps_its_ports(self) -> None:
        assert astuple(STANDALONE_IDENTITY.ports) == (8080, 8444, 8081, 8090, 7355, 7356, 7357, 7358, 7370)


class TestReadAppIdentity:
    def test_reads_names_ports_and_components(self, manifest_file: Path) -> None:
        assert read_app_identity(write_manifest(manifest_file)) == AIR

    def test_other_keys_are_ignored(self, manifest_file: Path) -> None:
        assert read_app_identity(write_manifest(manifest_file, spare="value")) == AIR

    def test_decoders_come_in_a_fixed_order_without_repeats(self, manifest_file: Path) -> None:
        identity = read_app_identity(write_manifest(manifest_file, decoders=["voice", "ais", "aprs", "ais"]))

        assert identity.decoders == ("aprs", "ais", "voice")

    @pytest.mark.parametrize("decoders", ["adsb", None, ["dmr"], [7], [["adsb"]], ["stub"]])
    def test_refuses_decoders_install_sh_cant_build(self, manifest_file: Path, decoders: object) -> None:
        with pytest.raises(AppManifestError, match='"decoders" must be'):
            read_app_identity(write_manifest(manifest_file, decoders=decoders))

    @pytest.mark.parametrize(
        ("components", "uses_radio"), [(["air", "radio"], True), (["space", "docs"], False), ([], False)]
    )
    def test_an_app_uses_a_radio_when_it_runs_the_hub(
        self, manifest_file: Path, components: list[str], uses_radio: bool
    ) -> None:
        assert read_app_identity(write_manifest(manifest_file, components=components)).uses_radio is uses_radio

    def test_everything_installed_includes_the_radio_and_every_decoder(self) -> None:
        assert STANDALONE_IDENTITY.uses_radio
        assert STANDALONE_IDENTITY.decoders == ("aprs", "ais", "adsb", "voice")

    def test_the_title_is_trimmed(self, manifest_file: Path) -> None:
        assert read_app_identity(write_manifest(manifest_file, title="  Sentinel Air ")).title == "Sentinel Air"

    @pytest.mark.parametrize("app_id", ["a", "sdr2", "air-uk", "a" * 20])
    def test_accepts_plain_ids(self, manifest_file: Path, app_id: str) -> None:
        assert read_app_identity(write_manifest(manifest_file, id=app_id)).command == f"sentinel-{app_id}"

    @pytest.mark.parametrize(
        "app_id",
        [None, 7, "", "Air", "2air", "-air", "air-", "air--uk", "air_uk", "air.app", "../air", "air\n", "a" * 21],
    )
    def test_refuses_ids_unsafe_in_service_and_file_names(self, manifest_file: Path, app_id: object) -> None:
        with pytest.raises(AppManifestError, match='"id" must be'):
            read_app_identity(write_manifest(manifest_file, id=app_id))

    def test_the_main_apps_command_is_plain_sentinel(self, manifest_file: Path) -> None:
        assert read_app_identity(write_manifest(manifest_file, id="sentinel")).command == "sentinel"

    def test_an_app_that_was_never_renamed_has_no_former_names(self, manifest_file: Path) -> None:
        identity = read_app_identity(write_manifest(manifest_file))

        assert identity.former_commands == ()
        assert identity.under_former_names() == ()

    def test_former_ids_become_the_commands_the_app_had(self, manifest_file: Path) -> None:
        manifest = write_manifest(manifest_file, id="sentinel", formerIds=["suite", "all"])

        assert read_app_identity(manifest).former_commands == ("sentinel-suite", "sentinel-all")

    def test_under_a_former_name_only_the_command_differs(self, manifest_file: Path) -> None:
        identity = read_app_identity(write_manifest(manifest_file, id="sky", formerIds=["air"]))

        assert identity.under_former_names() == (AIR,)

    @pytest.mark.parametrize("former_ids", [None, "suite", {"suite": 1}])
    def test_refuses_former_ids_that_are_no_list(self, manifest_file: Path, former_ids: object) -> None:
        with pytest.raises(AppManifestError, match='"formerIds" must be a list'):
            read_app_identity(write_manifest(manifest_file, formerIds=former_ids))

    @pytest.mark.parametrize("former_id", [None, 7, "", "../air", "Suite"])
    def test_refuses_an_unsafe_former_id(self, manifest_file: Path, former_id: object) -> None:
        with pytest.raises(AppManifestError, match='"formerIds" must be lower-case'):
            read_app_identity(write_manifest(manifest_file, formerIds=["suite", former_id]))

    def test_refuses_the_current_id_as_a_former_one(self, manifest_file: Path) -> None:
        # Installing would otherwise remove the services it had just written.
        with pytest.raises(AppManifestError, match="must not hold the app's current"):
            read_app_identity(write_manifest(manifest_file, formerIds=["air"]))

    @pytest.mark.parametrize("title", [None, 7, "", "   ", "Air\nExecStart=/bin/sh", "Air\\", "Air\x00"])
    def test_refuses_titles_unsafe_in_a_unit_file(self, manifest_file: Path, title: object) -> None:
        with pytest.raises(AppManifestError, match='"title" must be'):
            read_app_identity(write_manifest(manifest_file, title=title))

    @pytest.mark.parametrize("port_base", [1030, 65520])
    def test_accepts_the_first_and_last_block(self, manifest_file: Path, port_base: int) -> None:
        ports = read_app_identity(write_manifest(manifest_file, portBase=port_base)).ports

        assert ports.web == port_base
        assert max(astuple(ports)) <= 65535

    @pytest.mark.parametrize("port_base", [None, True, "8110", 8110.0, 8115, 0, -10, 1020, 65530])
    def test_refuses_impossible_port_bases(self, manifest_file: Path, port_base: object) -> None:
        with pytest.raises(AppManifestError, match='"portBase" must be'):
            read_app_identity(write_manifest(manifest_file, portBase=port_base))

    def test_without_components_everything_installed_runs(self, manifest_file: Path) -> None:
        write_manifest(manifest_file)
        manifest_file.write_text(json.dumps({key: MANIFEST[key] for key in ("id", "title", "portBase")}))

        assert read_app_identity(manifest_file).components == ""

    def test_an_empty_component_list_means_core_alone_not_everything(self, manifest_file: Path) -> None:
        assert read_app_identity(write_manifest(manifest_file, components=[])).components == "core"

    @pytest.mark.parametrize("components", [None, "air", ["air", ""], ["air", 7], {"air": True}])
    def test_refuses_components_that_are_not_a_list_of_ids(self, manifest_file: Path, components: object) -> None:
        with pytest.raises(AppManifestError, match='"components" must be'):
            read_app_identity(write_manifest(manifest_file, components=components))

    @pytest.mark.parametrize("content", [b"", b"{", b"[]", b'"air"', b"\xff\xfe"])
    def test_a_file_that_is_not_a_json_object_names_the_file(self, manifest_file: Path, content: bytes) -> None:
        manifest_file.parent.mkdir()
        manifest_file.write_bytes(content)

        with pytest.raises(AppManifestError) as refusal:
            read_app_identity(manifest_file)

        assert str(refusal.value).startswith(f"{manifest_file}: ")

    def test_a_missing_file_is_a_manifest_error(self, manifest_file: Path) -> None:
        with pytest.raises(AppManifestError, match="No such file"):
            read_app_identity(manifest_file)


class TestAppIdentity:
    def test_a_mounted_platform_is_the_app_that_mounts_it(self, platform_root: Path) -> None:
        assert app_identity(platform_root) == AIR

    def test_an_unmounted_platform_is_sentinel(self, tmp_path: Path) -> None:
        assert app_identity(tmp_path) == STANDALONE_IDENTITY
        assert STANDALONE_IDENTITY.command == "sentinel"

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("run `sentinel start` now", "run `sentinel-air start` now"),
            ("`sudo sentinel restart`", "`sudo sentinel-air restart`"),
            ("`sentinel`", "`sentinel-air`"),
            ("`sentinel start` or `sentinel stop`", "`sentinel-air start` or `sentinel-air stop`"),
            ("edit `sentinel.env` in sentinel", "edit `sentinel.env` in sentinel"),
            ("`sentinel-air start`", "`sentinel-air start`"),
        ],
    )
    def test_only_quoted_commands_are_renamed(self, text: str, expected: str) -> None:
        assert AIR.name_commands(text) == expected
        assert STANDALONE_IDENTITY.name_commands(text) == text


class TestEnvironment:
    def test_the_defaults_are_the_apps_ports_and_components(self) -> None:
        assert default_environment(AIR) == {
            "SENTINEL_COMPONENTS": "air,radio",
            "WEB_HTTPS_PORT": "8112",
            "ADSB_OFFGRID_URL": "http://127.0.0.1:8113/data/aircraft.json",
            "DECODER_PCM_PORT": "8114",
            "DECODER_AUDIO_UDP_PORT": "8115",
            "APRS_DECODER_PCM_PORT": "8116",
            "AIS_DECODER_PCM_PORT": "8117",
        }

    def test_a_standalone_sentinels_defaults_are_the_settings_own(self) -> None:
        from backend.config import Settings

        fields = Settings.model_fields

        for name, value in default_environment(STANDALONE_IDENTITY).items():
            assert value == str(fields[name.lower()].default), name

    def test_sentinel_env_overrides_a_default_unless_blank(self, platform_root: Path) -> None:
        paths = default_paths("darwin", platform_root.parent)
        env_values = {"SENTINEL_COMPONENTS": "air", "DECODER_PCM_PORT": " ", "GUARD_CLIENT_NETWORKS": ""}

        environment = native_environment(paths, env_values, platform_root, 8110)

        assert environment["SENTINEL_COMPONENTS"] == "air"
        assert environment["DECODER_PCM_PORT"] == "8114"
        # Not one of the defaults, so blank is what the operator asked for.
        assert environment["GUARD_CLIENT_NETWORKS"] == ""

    def test_decoders_dial_and_listen_on_the_apps_ports(self, platform_root: Path, tmp_path: Path) -> None:
        paths = default_paths("darwin", platform_root.parent)

        adsb = fixed_decoder_environment("adsb", paths, platform_root, tmp_path)
        stub = fixed_decoder_environment("stub", paths, platform_root)

        assert (adsb["CONFIG_URL"], adsb["HTTP_PORT"]) == ("http://127.0.0.1:8110/api/sdr/adsb/config", "8113")
        assert (stub["SENTINEL_HUB_URL"], stub["PCM_PORT"]) == ("http://127.0.0.1:8110", "8118")

    def test_sdr_manager_dials_the_apps_service_listener(self, platform_root: Path) -> None:
        from sentinel_sdr_manager_local.native import fixed_environment, native_paths

        paths = native_paths(platform_root, {}, "darwin")

        assert fixed_environment(paths, 8000)["SENTINEL_CORE_URL"] == "http://127.0.0.1:8111"

    @pytest.mark.usefixtures("installed_in_air")
    def test_sdr_managers_messages_name_the_apps_command(self) -> None:
        from sentinel_sdr_manager_local.native import app_command

        assert app_command() == "sentinel-air"


class TestSystemdNames:
    @pytest.fixture
    def layout(self, platform_root: Path) -> ServiceLayout:
        return ServiceLayout(platform_root, default_paths("linux", platform_root.parent))

    def test_no_unit_shares_a_name_with_sentinels(self, layout: ServiceLayout) -> None:
        units = systemd_units(layout)

        assert tuple(units) == UnitNames("sentinel-air").files
        assert all(name.startswith("sentinel-air") for name in units)
        assert not set(units) & set(UnitNames("sentinel").files)

    def test_the_units_refer_to_each_other_by_the_apps_names(self, layout: ServiceLayout) -> None:
        units = systemd_units(layout)

        assert "PartOf=sentinel-air.target\n" in units["sentinel-air-app.service"]
        assert "WantedBy=sentinel-air.target\n" in units["sentinel-air-app.service"]
        assert "After=sentinel-air-app.service\n" in units["sentinel-air-decoder@.service"]
        assert "Description=Sentinel Air main app\n" in units["sentinel-air-app.service"]
        assert "`sentinel-air install`" in units["sentinel-air.target"]

    def test_a_percent_sign_in_the_title_is_not_a_specifier(self) -> None:
        assert "Description=100%% Air\n" in target_unit(AppIdentity(title="100% Air"))

    def test_the_control_manages_only_the_apps_units(self, tmp_path: Path) -> None:
        commands: list[list[str]] = []

        def record(command: list[str], *arguments: Any, **options: Any) -> CommandResult:
            commands.append(list(command))
            return CommandResult(0, "", "")

        (tmp_path / "sentinel-app.service").write_text("")
        control = SystemdControl(tmp_path, record, AIR)

        assert not control.is_installed()
        control.start()
        assert commands[-1][-1] == "sentinel-air.target"
        assert "sentinel-air-*" in control.logs_command(None, None, False, 10)
        assert "sentinel-air-decoder@ais.service" in control.logs_command("decoder", "ais", False, 10)


class TestLaunchdNames:
    def test_the_labels_and_file_names_are_the_apps(self, platform_root: Path) -> None:
        agents = launch_agents(ServiceLayout(platform_root, default_paths("darwin", platform_root.parent)), ["ais"])

        assert list(agents) == [
            "uk.sentinel-air.app.plist",
            "uk.sentinel-air.sdr-manager-local.plist",
            "uk.sentinel-air.decoder.ais.plist",
        ]
        assert [plistlib.loads(agent)["Label"] for agent in agents.values()] == [
            file_name.removesuffix(".plist") for file_name in agents
        ]

    def test_neither_app_sees_the_others_agents(self, tmp_path: Path) -> None:
        air = LaunchdControl(tmp_path, log_directory=tmp_path, identity=AIR)
        sentinel = LaunchdControl(tmp_path, log_directory=tmp_path, identity=STANDALONE_IDENTITY)
        air.agents_directory.mkdir(parents=True)
        for command in ("sentinel", "sentinel-air"):
            for process, kind in (("app", None), ("decoder", "ais")):
                label = launch_agent_label(process, kind, command)
                (air.agents_directory / f"{label}.plist").write_bytes(b"")

        assert air.installed_labels() == ["uk.sentinel-air.app", "uk.sentinel-air.decoder.ais"]
        assert sentinel.installed_labels() == ["uk.sentinel.app", "uk.sentinel.decoder.ais"]
        assert list(air.enabled_decoder_kinds()) == ["ais"]


@pytest.mark.usefixtures("installed_in_air")
class TestCommands:
    def test_run_listens_on_the_apps_ports(self) -> None:
        parsed = cli.parse(["run", "app"])

        assert (parsed.port, parsed.https_port, parsed.service_port) == (8110, 8112, 8111)
        assert cli.parse(["dev"]).port == 8110

    def test_help_uses_the_apps_command(self) -> None:
        assert cli.build_parser().prog == "sentinel-air"

    def test_an_older_sentinels_data_is_never_moved_into_an_app(
        self, platform_root: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(cli, "find_checkout", lambda: platform_root)

        assert cli.build_context().legacy is None

    def test_a_standalone_sentinel_still_looks_for_its_older_data(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(cli, "find_checkout", lambda: tmp_path)

        assert cli.build_context().legacy is not None

    def test_a_bad_manifest_stops_a_command_with_the_reason(
        self, manifest_file: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        write_manifest(manifest_file, portBase=80)

        assert cli.main(["status"]) != 0
        message = capsys.readouterr().err
        assert str(manifest_file) in message
        assert '"portBase" must be' in message

    def test_failures_name_the_apps_command(self, capsys: pytest.CaptureFixture[str]) -> None:
        service_commands._report("not installed; run `sentinel install`")

        assert capsys.readouterr().err == "sentinel-air: not installed; run `sentinel-air install`\n"

    def test_resetting_the_transmit_login_before_the_first_start_names_the_app(
        self, platform_root: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        paths = default_paths("darwin", platform_root.parent)

        assert reset_transmit_login(paths) != 0
        assert capsys.readouterr().err == (
            f"sentinel-air: no database at {paths.database}; it is made when Sentinel Air first starts\n"
        )

    def test_guard_bans_message_names_the_apps_command(self, capsys: pytest.CaptureFixture[str]) -> None:
        guard_command.run_guard(["bans"], default_paths("darwin", Path("/opt/air")))

        message = capsys.readouterr().err
        assert message.startswith("sentinel-air: ")
        assert "`sentinel " not in message

    def test_the_starter_env_file_names_the_apps_command(self, platform_root: Path) -> None:
        paths = default_paths("darwin", platform_root.parent)

        assert ensure_env_file(paths, None)
        assert "`sentinel " not in paths.env_file.read_text()

    def test_doctor_asks_the_apps_own_listener(self, platform_root: Path) -> None:
        paths = default_paths("darwin", platform_root.parent)
        context = build_doctor_context(paths, platform_root, control=None)  # type: ignore[arg-type]
        asked: list[str] = []
        context.http_json = lambda url, certificate_authority: (asked.append(url), (200, {"status": "ok"}))[1]

        assert context.app_health == {"status": "ok"}
        assert asked == ["http://127.0.0.1:8111/health"]
        assert context.identity == AIR
        assert len(doctor_checks(AIR.ports)) == len(doctor_checks(STANDALONE_IDENTITY.ports))
