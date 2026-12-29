"""What the service-manager files describe: the processes, the command each runs, and where things are.

Every unit or LaunchAgent runs the app venv's `sentinel run <process>`
(ADR 0009). The process names here are the contract `sentinel run` accepts:
`app`, `sdr-manager-local`, and `decoder <kind>`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from sentinel_app.app_identity import AppIdentity, app_identity
from sentinel_app.native_paths import NativeAppPaths, installation_roots

APP_PROCESS = "app"
SDR_MANAGER_LOCAL_PROCESS = "sdr-manager-local"
DECODER_PROCESS = "decoder"

DECODER_KINDS = ("voice", "aprs", "ais", "adsb", "stub")
"""The decoders a native install can enable, one process each (`decoder/<kind>/`; voice is `decoder/`).

The four with a credential are `service_access.DECODER_ACCESS`'s kinds; `adsb`
has none: it only serves `aircraft.json`, which Air polls.
"""

SDR_MANAGER_LOCAL_DATA_FOLDER = "sdr-manager-local"
"""SDR Manager local's own folder inside the data folder (its database and settings)."""

DEFAULT_SERVICE_USER = "sentinel"
"""The Linux user (and group) every process runs as; macOS runs them as the installing user."""

# A POSIX-portable user or group name: nothing systemd could read as another
# word, specifier or directive.
_ACCOUNT_NAME = re.compile(r"[a-z_][a-z0-9_-]{0,31}")


@dataclass(frozen=True)
class ServiceLayout:
    """Everything the unit and LaunchAgent text depends on.

    Raises:
        ValueError: `user` or `group` is not a plain account name.
    """

    checkout: Path
    """The platform checkout; the venv may belong to the app that mounts it."""
    paths: NativeAppPaths
    user: str = DEFAULT_SERVICE_USER
    group: str = DEFAULT_SERVICE_USER
    with_sdr_manager_local: bool = True
    """Off when the app uses no radio, or another app here already runs this machine's SDR Manager."""

    def __post_init__(self) -> None:
        for role, name in (("user", self.user), ("group", self.group)):
            if not _ACCOUNT_NAME.fullmatch(name):
                raise ValueError(f"service {role} {name!r} is not a plain account name")

    @property
    def identity(self) -> AppIdentity:
        """The app these services belong to, which their names start with."""
        return app_identity(self.checkout)

    @property
    def sentinel_executable(self) -> Path:
        """The `sentinel` script the app's venv installs (services/app's `[project.scripts]`)."""
        return installation_roots(self.checkout).virtual_environment / "bin" / "sentinel"

    @property
    def native_binaries(self) -> Path:
        """Where `scripts/install/decoders/` puts rtl_tcp, direwolf, readsb, dsd-fme and pmtiles."""
        return self.checkout / ".native" / "bin"

    @property
    def sdr_manager_local_data_directory(self) -> Path:
        return self.paths.data_directory / SDR_MANAGER_LOCAL_DATA_FOLDER


def run_arguments(process: str, decoder_kind: str | None = None) -> tuple[str, ...]:
    """The arguments after `sentinel` that start `process`, e.g. `("run", "decoder", "aprs")`.

    Raises:
        ValueError: an unknown process, a decoder without a known kind, or a
            kind given to a process that takes none.
    """
    if process == DECODER_PROCESS:
        if decoder_kind not in DECODER_KINDS:
            raise ValueError(f"unknown decoder kind {decoder_kind!r}; expected one of {DECODER_KINDS}")
        return ("run", DECODER_PROCESS, decoder_kind)
    if process not in (APP_PROCESS, SDR_MANAGER_LOCAL_PROCESS):
        raise ValueError(f"unknown process {process!r}")
    if decoder_kind is not None:
        raise ValueError(f"{process} takes no decoder kind")
    return ("run", process)
