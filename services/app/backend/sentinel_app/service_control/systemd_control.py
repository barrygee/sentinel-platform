"""Driving a native Sentinel's systemd units on Linux (`service_units.systemd` writes them).

Everything goes through `sentinel.target`: each service is `WantedBy=` and
`PartOf=` it, so starting the target starts every *enabled* service, and
stopping or restarting it does the same to all of them. Which services are
enabled is read back from the target's `.wants/` folder, where `systemctl
enable` puts its links, so a decoder enabled later (`sentinel decoders
enable`) is started, stopped, shown and uninstalled with the rest.

Every step needs root, as `systemctl` does for system units.
"""

from __future__ import annotations

from pathlib import Path

from sentinel_app.app_identity import STANDALONE_COMMAND, AppIdentity, app_identity
from sentinel_app.service_control.commands import CommandResult, CommandRunner, run_command
from sentinel_app.service_control.control import ProcessStatus, ServiceControlError
from sentinel_app.service_units.layout import APP_PROCESS, DECODER_PROCESS, SDR_MANAGER_LOCAL_PROCESS, ServiceLayout
from sentinel_app.service_units.systemd import (
    SYSTEMD_UNIT_DIRECTORY,
    UnitNames,
    systemd_units,
    unit_program,
)
from sentinel_app.service_units.unit_files import write_unit_files


class SystemdControl:
    """`ServiceControl` for one app's systemd system units in `unit_directory` (default: this app's)."""

    def __init__(
        self,
        unit_directory: Path = SYSTEMD_UNIT_DIRECTORY,
        runner: CommandRunner = run_command,
        identity: AppIdentity | None = None,
    ) -> None:
        self.unit_directory = unit_directory
        self.runner = runner
        self.unit_names = UnitNames((identity or app_identity()).command)

    @property
    def wants_directory(self) -> Path:
        """Where `systemctl enable` links each service the target pulls in."""
        return self.unit_directory / f"{self.unit_names.target}.wants"

    def _systemctl(self, *arguments: str) -> CommandResult:
        """Run `systemctl` and fail with its own message when it refuses."""
        result = self.runner(["systemctl", *arguments])
        if not result.succeeded:
            message = (result.error_output or result.output).strip() or f"exit code {result.exit_code}"
            raise ServiceControlError(f"`systemctl {' '.join(arguments)}` failed: {message}")
        return result

    def enabled_services(self) -> list[str]:
        """The services the target starts, sorted: the app, SDR Manager and every enabled decoder."""
        if not self.wants_directory.is_dir():
            return []
        return sorted(entry.name for entry in self.wants_directory.iterdir() if entry.name.endswith(".service"))

    def is_installed(self) -> bool:
        return (self.unit_directory / self.unit_names.app).is_file()

    def installed_program(self) -> Path | None:
        unit_file = self.unit_directory / self.unit_names.app
        return unit_program(unit_file.read_text()) if unit_file.is_file() else None

    def _commands_with(self, unit_suffix: str) -> list[str]:
        """The command of each Sentinel app that has a `<command><unit_suffix>` unit here, sorted."""
        return sorted(
            unit.name.removesuffix(unit_suffix)
            for unit in self.unit_directory.glob(f"{STANDALONE_COMMAND}*{unit_suffix}")
        )

    def installed_apps(self) -> list[str]:
        return self._commands_with("-app.service")

    def sdr_manager_owner(self) -> str | None:
        owners = self._commands_with("-sdr-manager-local.service")
        return self.unit_names.prefix if self.unit_names.prefix in owners else next(iter(owners), None)

    def _remove_sdr_manager(self) -> None:
        unit_file = self.unit_directory / self.unit_names.sdr_manager_local
        if unit_file.is_file():
            self._systemctl("disable", "--now", self.unit_names.sdr_manager_local)
            unit_file.unlink()

    def install(self, layout: ServiceLayout, start: bool) -> list[Path]:
        services = [self.unit_names.app]
        if layout.with_sdr_manager_local:
            services.append(self.unit_names.sdr_manager_local)
        else:
            self._remove_sdr_manager()
        written = write_unit_files(self.unit_directory, systemd_units(layout))
        self._systemctl("daemon-reload")
        # The target too, so it starts at boot. Decoders are opt-in.
        self._systemctl("enable", self.unit_names.target, *services)
        if start:
            # `restart`, not `start`: a reinstall (an update) must pick up the new code.
            self._systemctl("restart", self.unit_names.target)
        return written

    def uninstall(self) -> list[Path]:
        if self.is_installed():
            self._systemctl("disable", "--now", self.unit_names.target, *self.enabled_services())
        removed: list[Path] = []
        for relative_name in self.unit_names.files:
            unit_file = self.unit_directory / relative_name
            if unit_file.is_file():
                unit_file.unlink()
                removed.append(unit_file)
        drop_in_folder = (self.unit_directory / self.unit_names.adsb_any_address_drop_in).parent
        if drop_in_folder.is_dir() and not any(drop_in_folder.iterdir()):
            drop_in_folder.rmdir()
        self._systemctl("daemon-reload")
        return removed

    def start(self) -> None:
        self._systemctl("start", self.unit_names.target)

    def stop(self) -> None:
        # The services by name too: stopping only the target returns while
        # they are still shutting down, so `status` straight after shows them
        # "deactivating".
        self._systemctl("stop", self.unit_names.target, *self.enabled_services())

    def restart(self) -> None:
        self._systemctl("restart", self.unit_names.target)

    def statuses(self) -> list[ProcessStatus]:
        statuses = []
        for unit in self.enabled_services():
            # `is-active` exits non-zero for anything but active, with the state on stdout.
            state = self.runner(["systemctl", "is-active", unit]).output.strip() or "unknown"
            statuses.append(ProcessStatus(unit, state == "active", state))
        return statuses

    def enabled_decoder_kinds(self) -> list[str]:
        """Each `sentinel-decoder@<kind>.service` the target pulls in, by kind."""
        prefix = self.unit_names.decoder_template.removesuffix(".service")
        return [
            unit.removeprefix(prefix).removesuffix(".service")
            for unit in self.enabled_services()
            if unit.startswith(prefix)
        ]

    def enable_decoder(self, layout: ServiceLayout, decoder_kind: str, start: bool) -> list[Path]:
        """`systemctl enable` the template's instance: `install` already wrote the template, so nothing is written."""
        unit = self.unit_names.decoder_instance(decoder_kind)
        now = ["--now"] if start else []
        self._systemctl("enable", *now, unit)
        return []

    def disable_decoder(self, decoder_kind: str) -> list[Path]:
        """`systemctl disable --now` the instance; the template stays for the other decoders."""
        self._systemctl("disable", "--now", self.unit_names.decoder_instance(decoder_kind))
        return []

    def logs_command(self, process: str | None, decoder_kind: str | None, follow: bool, lines: int) -> list[str]:
        command = ["journalctl", "--unit", self._unit_for_process(process, decoder_kind), "--lines", str(lines)]
        return [*command, "--follow"] if follow else command

    def _unit_for_process(self, process: str | None, decoder_kind: str | None) -> str:
        """journalctl's `--unit` value for a process: its unit, or a pattern for every one of the app's when None.

        Raises:
            ValueError: an unknown process or decoder kind.
        """
        if process is None:
            return f"{self.unit_names.prefix}-*"
        if process == APP_PROCESS:
            return self.unit_names.app
        if process == SDR_MANAGER_LOCAL_PROCESS:
            return self.unit_names.sdr_manager_local
        if process == DECODER_PROCESS and decoder_kind is not None:
            return self.unit_names.decoder_instance(decoder_kind)
        raise ValueError(f"unknown process {process!r}")
