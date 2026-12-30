"""Driving a native Sentinel's LaunchAgents on macOS (`service_units.launchd` writes them).

launchd has no target: each process is its own agent in the user's
`gui/<uid>` domain, loaded with `launchctl bootstrap` and unloaded with
`launchctl bootout`. Which processes are installed is read back from the
app's `uk.<command>.*.plist` files in `~/Library/LaunchAgents/`, so a decoder enabled
later (`sentinel decoders enable`) is started, stopped, shown and uninstalled
with the rest.

A loaded agent with `RunAtLoad` starts at once and again at every login.
`stop` unloads every agent; they load again at the next login or `start`.
"""

from __future__ import annotations

import os
import re
import time
from collections.abc import Callable
from pathlib import Path

from sentinel_app.app_identity import STANDALONE_COMMAND, AppIdentity, app_identity
from sentinel_app.native_paths import LOG_FOLDER_NAME, installation_roots
from sentinel_app.service_control.commands import CommandResult, CommandRunner, run_command
from sentinel_app.service_control.control import ProcessStatus, ServiceControlError
from sentinel_app.service_units.launchd import (
    LABEL_DOMAIN,
    label_prefix,
    launch_agent_label,
    launch_agent_plist,
    launch_agent_program,
    launch_agents_directory,
    process_name,
)
from sentinel_app.service_units.layout import (
    APP_PROCESS,
    DECODER_KINDS,
    DECODER_PROCESS,
    SDR_MANAGER_LOCAL_PROCESS,
    ServiceLayout,
)
from sentinel_app.service_units.unit_files import write_unit_files

LOG_FILE_SUFFIX = ".log"

# `launchctl print` lines such as "\tstate = running" and "\tpid = 4242".
_STATE_LINE = re.compile(r"^\s*state = (?P<state>\S+)", re.MULTILINE)
_PID_LINE = re.compile(r"^\s*pid = (?P<pid>\d+)", re.MULTILINE)

# `launchctl bootout` returns while launchd is still stopping the agent, and a
# `bootstrap` of the same label before it has gone fails with "Bootstrap failed:
# 5: Input/output error". So an unload waits, checking this often, until
# `launchctl print` no longer finds the label, for at most this long.
UNLOAD_POLL_SECONDS = 0.1
UNLOAD_TIMEOUT_SECONDS = 15.0


class LaunchdControl:
    """`ServiceControl` for one app's LaunchAgents (default: this app's), for the user whose home folder is `home`."""

    def __init__(
        self,
        home: Path,
        log_directory: Path | None = None,
        runner: CommandRunner = run_command,
        user_id: Callable[[], int] = os.getuid,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        identity: AppIdentity | None = None,
    ) -> None:
        self.home = home
        self.log_directory = log_directory or installation_roots().app_root / LOG_FOLDER_NAME
        self.runner = runner
        self.user_id = user_id
        self.clock = clock
        self.sleep = sleep
        self.identity = identity or app_identity()

    @property
    def label_prefix(self) -> str:
        """What every one of this app's labels starts with, e.g. `uk.sentinel.`."""
        return label_prefix(self.identity.command)

    def _label(self, process: str, decoder_kind: str | None = None) -> str:
        return launch_agent_label(process, decoder_kind, self.identity.command)

    @property
    def agents_directory(self) -> Path:
        return launch_agents_directory(self.home)

    @property
    def domain(self) -> str:
        """The user's GUI session, where LaunchAgents run."""
        return f"gui/{self.user_id()}"

    def _launchctl(self, *arguments: str) -> CommandResult:
        """Run `launchctl` and fail with its own message when it refuses."""
        result = self.runner(["launchctl", *arguments])
        if not result.succeeded:
            message = (result.error_output or result.output).strip() or f"exit code {result.exit_code}"
            raise ServiceControlError(f"`launchctl {' '.join(arguments)}` failed: {message}")
        return result

    def installed_labels(self) -> list[str]:
        """Every Sentinel LaunchAgent in the folder: the app, SDR Manager, then each decoder, by label."""
        if not self.agents_directory.is_dir():
            return []
        labels = [
            entry.name.removesuffix(".plist")
            for entry in self.agents_directory.iterdir()
            if entry.name.startswith(self.label_prefix) and entry.name.endswith(".plist")
        ]
        order = [self._label(APP_PROCESS), self._label(SDR_MANAGER_LOCAL_PROCESS)]
        return sorted(labels, key=lambda label: (order.index(label) if label in order else len(order), label))

    def enabled_decoder_kinds(self) -> list[str]:
        """The decoders that have a LaunchAgent, so a reinstall rewrites theirs too."""
        kinds = [label.removeprefix(f"{self.label_prefix}{DECODER_PROCESS}.") for label in self.installed_labels()]
        return [kind for kind in kinds if kind in DECODER_KINDS]

    def _plist_path(self, label: str) -> Path:
        return self.agents_directory / f"{label}.plist"

    def is_loaded(self, label: str) -> bool:
        return self.runner(["launchctl", "print", f"{self.domain}/{label}"]).succeeded

    def _load(self, label: str) -> None:
        self._launchctl("bootstrap", self.domain, str(self._plist_path(label)))

    def _unload(self, label: str) -> None:
        """Unload the agent if it is loaded, and return only once launchd has let it go."""
        if not self.is_loaded(label):
            return
        self._launchctl("bootout", f"{self.domain}/{label}")
        deadline = self.clock() + UNLOAD_TIMEOUT_SECONDS
        while self.is_loaded(label):
            if self.clock() >= deadline:
                raise ServiceControlError(
                    f"{label} was still loaded {UNLOAD_TIMEOUT_SECONDS:g} seconds after `launchctl bootout`"
                )
            self.sleep(UNLOAD_POLL_SECONDS)

    def is_installed(self) -> bool:
        return self._plist_path(self._label(APP_PROCESS)).is_file()

    def installed_program(self) -> Path | None:
        plist = self._plist_path(self._label(APP_PROCESS))
        return launch_agent_program(plist.read_bytes()) if plist.is_file() else None

    def _commands_with(self, process: str) -> list[str]:
        """The command of each Sentinel app that has a LaunchAgent for `process`, sorted."""
        prefix, suffix = f"{LABEL_DOMAIN}.", f".{process_name(process)}.plist"
        return sorted(
            plist.name.removeprefix(prefix).removesuffix(suffix)
            for plist in self.agents_directory.glob(f"{prefix}{STANDALONE_COMMAND}*{suffix}")
        )

    def installed_apps(self) -> list[str]:
        return self._commands_with(APP_PROCESS)

    def sdr_manager_owner(self) -> str | None:
        owners = self._commands_with(SDR_MANAGER_LOCAL_PROCESS)
        return self.identity.command if self.identity.command in owners else next(iter(owners), None)

    def _remove_agent(self, label: str) -> list[Path]:
        """Unload the agent and delete its file; returns the file when there was one."""
        self._unload(label)
        plist = self._plist_path(label)
        if not plist.is_file():
            return []
        plist.unlink()
        return [plist]

    def install(self, layout: ServiceLayout, start: bool) -> list[Path]:
        processes: list[tuple[str, str | None]] = [
            (APP_PROCESS, None),
            *([(SDR_MANAGER_LOCAL_PROCESS, None)] if layout.with_sdr_manager_local else []),
            *((DECODER_PROCESS, kind) for kind in self.enabled_decoder_kinds()),
        ]
        files = {
            f"{self._label(process, kind)}.plist": launch_agent_plist(layout, process, kind)
            for process, kind in processes
        }
        # Unload first: launchd keeps the old definition of a loaded agent, and
        # SDR Manager's label is the one the older `sdr-manager-local install` used.
        labels = [self._label(process, kind) for process, kind in processes]
        for label in labels:
            self._unload(label)
        if not layout.with_sdr_manager_local:
            self._remove_agent(self._label(SDR_MANAGER_LOCAL_PROCESS))
        written = write_unit_files(self.agents_directory, files)
        if start:
            for label in labels:
                self._load(label)
        return written

    def uninstall(self) -> list[Path]:
        removed = []
        for label in self.installed_labels():
            self._unload(label)
            plist = self._plist_path(label)
            plist.unlink()
            removed.append(plist)
        return removed

    def start(self) -> None:
        for label in self.installed_labels():
            if not self.is_loaded(label):
                self._load(label)

    def stop(self) -> None:
        for label in self.installed_labels():
            self._unload(label)

    def restart(self) -> None:
        for label in self.installed_labels():
            if self.is_loaded(label):
                # Kill and start again in place: the agent stays loaded throughout.
                self._launchctl("kickstart", "-k", f"{self.domain}/{label}")
            else:
                self._load(label)

    def statuses(self) -> list[ProcessStatus]:
        statuses = []
        for label in self.installed_labels():
            result = self.runner(["launchctl", "print", f"{self.domain}/{label}"])
            if not result.succeeded:
                statuses.append(ProcessStatus(label, False, "not loaded"))
                continue
            state_match = _STATE_LINE.search(result.output)
            pid_match = _PID_LINE.search(result.output)
            state = state_match["state"] if state_match else "unknown"
            detail = f"{state} (pid {pid_match['pid']})" if pid_match else state
            statuses.append(ProcessStatus(label, state == "running", detail))
        return statuses

    def enable_decoder(self, layout: ServiceLayout, decoder_kind: str, start: bool) -> list[Path]:
        """Write the decoder's LaunchAgent and load it when `start` is set (it then also starts at every login)."""
        label = self._label(DECODER_PROCESS, decoder_kind)
        # Unload first: launchd keeps the old definition of a loaded agent.
        self._unload(label)
        written = write_unit_files(
            self.agents_directory, {f"{label}.plist": launch_agent_plist(layout, DECODER_PROCESS, decoder_kind)}
        )
        if start:
            self._load(label)
        return written

    def disable_decoder(self, decoder_kind: str) -> list[Path]:
        """Unload the decoder's LaunchAgent and delete it, so it no longer starts at login."""
        return self._remove_agent(self._label(DECODER_PROCESS, decoder_kind))

    def log_files(self, process: str | None, decoder_kind: str | None) -> list[Path]:
        """The log of `process`, or of every installed agent when None (`launch_agent_plist`'s file names)."""
        if process is not None:
            return [self.log_directory / f"{process_name(process, decoder_kind)}{LOG_FILE_SUFFIX}"]
        names = [label.removeprefix(self.label_prefix) for label in self.installed_labels()]
        return [self.log_directory / f"{name}{LOG_FILE_SUFFIX}" for name in names]

    def logs_command(self, process: str | None, decoder_kind: str | None, follow: bool, lines: int) -> list[str]:
        """`tail` over the log files: `-F` follows a file across launchd recreating it."""
        log_files = self.log_files(process, decoder_kind)
        if not log_files:
            raise ServiceControlError("Sentinel is not installed, so there are no logs; run `sentinel install`")
        follow_option = ["-F"] if follow else []
        return ["tail", "-n", str(lines), *follow_option, *(str(log_file) for log_file in log_files)]
