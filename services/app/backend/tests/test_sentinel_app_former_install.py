"""Installing a renamed app over the services it had under its former name (`service_control.former_install`).

Both real service managers run here, on temporary folders, with a stand-in for
`launchctl` and `systemctl` that keeps track of what is loaded or enabled.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path

import pytest

from sentinel_app import service_commands
from sentinel_app.app_identity import AppIdentity, read_app_identity
from sentinel_app.native_paths import APP_MANIFEST_FILE_NAME, default_paths
from sentinel_app.service_commands import CommandContext, CommandFailure
from sentinel_app.service_control.commands import CommandResult
from sentinel_app.service_control.control import ServiceControl, ServiceControlError
from sentinel_app.service_control.former_install import former_controls
from sentinel_app.service_control.launchd_control import LaunchdControl
from sentinel_app.service_control.systemd_control import SystemdControl
from sentinel_app.service_units.layout import ServiceLayout

NEW_NAMES = {"id": "sentinel", "formerIds": ["suite"]}


class Machine:
    """One computer: its service files, what its service manager was asked, and which services run."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.running: set[str] = set()
        self.ran_together = False
        """Whether the services of both names were ever up at once: they share ports and a database."""
        self.refuse: Callable[[Sequence[str]], bool] = lambda command: False

    def control(self, identity: AppIdentity) -> ServiceControl:
        raise NotImplementedError

    def start_services(self, services: Iterable[str]) -> None:
        self.running.update(services)
        self.ran_together |= len({"sentinel-suite" in service for service in self.running}) > 1

    def service_files(self) -> set[str]:
        return {path.name for path in self.folder.rglob("*") if path.is_file() and "sentinel" in path.name}


class Mac(Machine):
    def control(self, identity: AppIdentity) -> ServiceControl:
        return LaunchdControl(self.folder, self.folder / "logs", runner=self.run, identity=identity)

    def run(self, command: Sequence[str]) -> CommandResult:
        if self.refuse(command):
            return CommandResult(1, "", "refused")
        label = command[-1].rsplit("/", 1)[-1].removesuffix(".plist")
        if command[1] == "print":
            return CommandResult(0 if label in self.running else 1, "", "")
        if command[1] == "bootstrap":
            self.start_services([label])
        elif command[1] == "bootout":
            self.running.remove(label)
        return CommandResult(0, "", "")


class LinuxBox(Machine):
    def control(self, identity: AppIdentity) -> ServiceControl:
        return SystemdControl(self.folder, self.run, identity)

    def run(self, command: Sequence[str]) -> CommandResult:
        if self.refuse(command):
            return CommandResult(1, "", "refused")
        verb, units = command[1], [unit for unit in command[2:] if not unit.startswith("--")]
        services = [unit for unit in units if unit.endswith(".service")]
        if verb == "enable":
            for service in services:
                wants = self.folder / f"{self.app_of(service)}.target.wants"
                wants.mkdir(exist_ok=True)
                (wants / service).touch()
            if "--now" in command:
                self.start_services(services)
        elif verb == "restart":
            for target in units:
                self.start_services(path.name for path in (self.folder / f"{target}.wants").iterdir())
        elif verb in ("stop", "disable"):
            self.running.difference_update(services)
            if verb == "disable":
                for service in services:
                    (self.folder / f"{self.app_of(service)}.target.wants" / service).unlink()
        return CommandResult(0, "", "")

    @staticmethod
    def app_of(service: str) -> str:
        return "sentinel-suite" if service.startswith("sentinel-suite") else "sentinel"


@pytest.fixture(params=[Mac, LinuxBox], ids=["macOS", "Linux"])
def machine(request: pytest.FixtureRequest, tmp_path: Path) -> Machine:
    folder = tmp_path / "machine"
    folder.mkdir()
    return request.param(folder)


def app_folder(tmp_path: Path, name: str, **names: object) -> Path:
    """An app's checkout with its program in place, under the names given."""
    root = tmp_path / name
    (root / "sentinel").mkdir(parents=True, exist_ok=True)
    program = root / ".venv" / "bin" / "sentinel"
    program.parent.mkdir(parents=True, exist_ok=True)
    program.touch()
    manifest = {"title": "Sentinel", "portBase": 8160, "components": ["radio"], "decoders": ["aprs", "ais"], **names}
    (root / APP_MANIFEST_FILE_NAME).write_text(json.dumps(manifest))
    return root


def context_for(machine: Machine, root: Path) -> CommandContext:
    identity = read_app_identity(root / APP_MANIFEST_FILE_NAME)
    return CommandContext(
        paths=default_paths("darwin", root),
        checkout=root / "sentinel",
        control=machine.control(identity),
        # The service manager is the machine's; this only leaves out root and the account lookup.
        is_linux=False,
        make_credentials=lambda paths, checkout: None,
        former_controls=tuple(machine.control(former) for former in identity.under_former_names()),
    )


def install(context: CommandContext, start: bool = True) -> int:
    return service_commands.install(context, "sentinel", "sentinel", start)


def install_under_the_old_name(machine: Machine, tmp_path: Path) -> Path:
    """The app as `sentinel-suite`, running, with the APRS decoder switched on."""
    root = app_folder(tmp_path, "app", id="suite")
    context = context_for(machine, root)
    install(context)
    context.control.enable_decoder(ServiceLayout(context.checkout, context.paths, "sentinel", "sentinel"), "aprs", True)
    return root


def test_the_old_services_are_replaced_and_their_decoders_stay_on(
    machine: Machine, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = install_under_the_old_name(machine, tmp_path)
    (root / "data" / "sentinel.db").write_text("kept")
    assert all("sentinel-suite" in service for service in machine.running) and len(machine.running) == 3
    capsys.readouterr()

    app_folder(tmp_path, "app", **NEW_NAMES)
    context = context_for(machine, root)
    assert install(context) == 0

    assert not [name for name in machine.service_files() | machine.running if "sentinel-suite" in name]
    assert context.control.enabled_decoder_kinds() == ["aprs"]
    # The app, its own SDR Manager (not one shared with its former self) and the decoder.
    assert len(machine.running) == 3
    assert not machine.ran_together
    assert context.control.sdr_manager_owner() == "sentinel"
    assert (root / "data" / "sentinel.db").read_text() == "kept"
    output = capsys.readouterr().out
    assert "from before this app was renamed" in output
    assert "already runs this machine's SDR Manager" not in output


def test_without_start_nothing_is_left_running(machine: Machine, tmp_path: Path) -> None:
    root = install_under_the_old_name(machine, tmp_path)
    app_folder(tmp_path, "app", **NEW_NAMES)
    context = context_for(machine, root)

    install(context, start=False)

    assert machine.running == set()
    assert context.control.enabled_decoder_kinds() == ["aprs"]


def test_a_first_install_has_nothing_to_replace(
    machine: Machine, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    context = context_for(machine, app_folder(tmp_path, "app", **NEW_NAMES))

    assert install(context) == 0

    assert len(machine.running) == 2
    assert "renamed" not in capsys.readouterr().out


def test_an_old_install_in_another_folder_is_left_alone(machine: Machine, tmp_path: Path) -> None:
    old_root = install_under_the_old_name(machine, tmp_path)
    files, running = machine.service_files(), set(machine.running)

    with pytest.raises(CommandFailure, match="already installed from another folder") as failure:
        install(context_for(machine, app_folder(tmp_path, "second", **NEW_NAMES)))

    assert str(old_root / ".venv" / "bin" / "sentinel") in str(failure.value)
    assert (machine.service_files(), machine.running) == (files, running)


def test_an_install_that_fails_part_way_can_be_run_again(machine: Machine, tmp_path: Path) -> None:
    root = install_under_the_old_name(machine, tmp_path)
    app_folder(tmp_path, "app", **NEW_NAMES)
    context = context_for(machine, root)

    # Starting or registering the new services fails; stopping the old ones had worked.
    machine.refuse = lambda command: command[1] in ("bootstrap", "enable")
    with pytest.raises(ServiceControlError):
        install(context)
    assert any("sentinel-suite" in name for name in machine.service_files())

    machine.refuse = lambda command: False
    install(context)

    assert not [name for name in machine.service_files() if "sentinel-suite" in name]
    assert context.control.enabled_decoder_kinds() == ["aprs"]


def test_former_controls_drive_each_former_names_services(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "sentinel_app.service_control.former_install.service_control_for", lambda identity: identity.command
    )
    identity = AppIdentity(former_commands=("sentinel-suite", "sentinel-all"))

    assert former_controls(identity) == ("sentinel-suite", "sentinel-all")
    assert former_controls(AppIdentity()) == ()
