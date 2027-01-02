"""Which app this is: its names and ports, from the app root's `sentinel-app.json`.

Several apps built on the platform can run on one machine, beside an existing
Sentinel. Each needs service names, a command and ports of its own, and all of
them follow from its manifest:

    {
      "id": "air",
      "title": "Sentinel Air",
      "portBase": 8110,
      "components": ["air", "radio", "sdr-manager-remote", "docs"],
      "decoders": ["adsb"]
    }

- `id` names the command and the services: `sentinel-air`,
  `sentinel-air.target`, `uk.sentinel-air.app`. The id `sentinel` is the one
  exception: that app's command and services are plain `sentinel`.
- `formerIds` (optional) is what the app's `id` used to be. Installing it
  replaces the services it had under those names (`former_install.py`).
- `portBase` starts the block of ten ports the app listens on (`AppPorts`).
- `components` (optional) is what the app runs when `SENTINEL_COMPONENTS` is
  not set; without it, everything installed.
- `decoders` (optional) is the decoders the app can use: the only ones
  `install.sh` offers and builds. Without it, none.

Other keys are ignored here. A platform checkout that no app mounts is
Sentinel itself, with the names and ports it always had
(`STANDALONE_IDENTITY`).

SDR Manager's own port (8000) is not in the block: one SDR Manager serves the
whole machine, at the port other Sentinels expect it on.

Nothing here imports `backend`: the launcher needs the ports before the app's
settings are read.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from sentinel_app.native_paths import APP_MANIFEST_FILE_NAME, installation_roots

STANDALONE_COMMAND = "sentinel"

MAIN_APP_ID = "sentinel"
"""The id of the app that takes the plain `sentinel` name: the one with every section."""

# Short enough that `sentinel-<id>` is also a valid Linux account name. Letters, digits and
# single dashes only: it goes into unit names, LaunchAgent labels and file names.
_APP_ID = re.compile(r"[a-z][a-z0-9]*(-[a-z0-9]+)*")
APP_ID_MAX_LENGTH = 20

RADIO_COMPONENT = "radio"
"""The radio hub's component id: an app without it uses no dongle, so it needs no SDR Manager."""

BUILDABLE_DECODERS = ("aprs", "ais", "adsb", "voice")
"""The decoders `install.sh` can build, in the order it asks about them."""

PORT_BLOCK_SIZE = 10
LOWEST_PORT_BASE = 1030
"""The first block above the privileged ports, which the services' account can't listen on."""
HIGHEST_PORT_BASE = 65520

# A `sentinel …` command quoted in a message, with or without sudo.
_QUOTED_COMMAND = re.compile(r"`(sudo )?sentinel(?=[ `])")


class AppManifestError(ValueError):
    """`sentinel-app.json` can't be read or names something impossible; the message says what to fix."""


@dataclass(frozen=True)
class AppPorts:
    """Every port the app and its decoders listen on. The defaults are a standalone Sentinel's."""

    web: int = 8080
    https: int = 8444
    service: int = 8081
    """The loopback listener for SDR Manager (`/internal/*` and settings)."""
    adsb_decoder: int = 8090
    """Where the ADS-B decoder serves `aircraft.json`, on loopback."""
    voice_pcm: int = 7355
    voice_audio_udp: int = 7356
    aprs_pcm: int = 7357
    ais_pcm: int = 7358
    stub_pcm: int = 7370

    @classmethod
    def in_block(cls, port_base: int) -> AppPorts:
        """The ports of the app whose block starts at `port_base`; the block's last port is spare."""
        return cls(
            web=port_base,
            service=port_base + 1,
            https=port_base + 2,
            adsb_decoder=port_base + 3,
            voice_pcm=port_base + 4,
            voice_audio_udp=port_base + 5,
            aprs_pcm=port_base + 6,
            ais_pcm=port_base + 7,
            stub_pcm=port_base + 8,
        )


@dataclass(frozen=True)
class AppIdentity:
    """The names and ports that tell this app apart from the others on the machine."""

    title: str = "Sentinel"
    command: str = STANDALONE_COMMAND
    """What the operator types, and what the service names start with."""
    ports: AppPorts = field(default_factory=AppPorts)
    components: str = ""
    """The default for `SENTINEL_COMPONENTS`; empty means everything installed."""
    decoders: tuple[str, ...] = BUILDABLE_DECODERS
    """The decoders `install.sh` may build for it, in `BUILDABLE_DECODERS`' order."""
    former_commands: tuple[str, ...] = ()
    """The commands this app had before it was renamed."""

    @property
    def uses_radio(self) -> bool:
        """Whether the app runs the radio hub, going by its manifest."""
        return not self.components or RADIO_COMPONENT in self.components.split(",")

    def under_former_names(self) -> tuple[AppIdentity, ...]:
        """This app as it was under each of its former names."""
        return tuple(replace(self, command=command, former_commands=()) for command in self.former_commands)

    def name_commands(self, text: str) -> str:
        """`text` with each quoted `` `sentinel …` `` command under this app's own name."""
        return _QUOTED_COMMAND.sub(lambda match: f"`{match[1] or ''}{self.command}", text)


STANDALONE_IDENTITY = AppIdentity()


def _command_for(app_id: object, key: str) -> str:
    """The command of the app with this id; `key` is where the manifest gives it, for the message."""
    if not isinstance(app_id, str) or len(app_id) > APP_ID_MAX_LENGTH or not _APP_ID.fullmatch(app_id):
        raise AppManifestError(
            f'"{key}" must be lower-case letters, digits and single dashes, at most {APP_ID_MAX_LENGTH} characters'
        )
    return STANDALONE_COMMAND if app_id == MAIN_APP_ID else f"{STANDALONE_COMMAND}-{app_id}"


def _former_commands(manifest: dict[str, Any], command: str) -> tuple[str, ...]:
    former_ids = manifest.get("formerIds", [])
    if not isinstance(former_ids, list):
        raise AppManifestError('"formerIds" must be a list of ids this app used to have')
    former_commands = tuple(_command_for(former_id, "formerIds") for former_id in former_ids)
    if command in former_commands:
        raise AppManifestError('"formerIds" must not hold the app\'s current "id"')
    return former_commands


def _title(manifest: dict[str, Any]) -> str:
    title = manifest.get("title")
    # It goes into unit files, where a line break starts a new directive and a backslash can join two lines.
    if not isinstance(title, str) or not title.strip() or not title.isprintable() or "\\" in title:
        raise AppManifestError('"title" must be the app\'s name, on one line, without backslashes')
    return title.strip()


def _port_base(manifest: dict[str, Any]) -> int:
    port_base = manifest.get("portBase")
    # `type`, not `isinstance`: JSON's `true` is a Python int too.
    if (
        type(port_base) is not int
        or not LOWEST_PORT_BASE <= port_base <= HIGHEST_PORT_BASE
        or port_base % PORT_BLOCK_SIZE
    ):
        raise AppManifestError(
            f'"portBase" must be a multiple of {PORT_BLOCK_SIZE} from {LOWEST_PORT_BASE} to {HIGHEST_PORT_BASE}'
        )
    return port_base


def _components(manifest: dict[str, Any]) -> str:
    """`components` as a `SENTINEL_COMPONENTS` value. The app checks the ids as it starts (`components.py`)."""
    if "components" not in manifest:
        return ""
    components = manifest["components"]
    if not isinstance(components, list) or not all(isinstance(entry, str) and entry.strip() for entry in components):
        raise AppManifestError('"components" must be a list of component ids')
    # An empty value would mean everything, so an empty list is spelled `core`, which means core alone.
    return ",".join(components) or "core"


def _decoders(manifest: dict[str, Any]) -> tuple[str, ...]:
    decoders = manifest.get("decoders", [])
    if not isinstance(decoders, list) or not all(kind in BUILDABLE_DECODERS for kind in decoders):
        raise AppManifestError(f'"decoders" must be a list of decoders, from: {", ".join(BUILDABLE_DECODERS)}')
    return tuple(kind for kind in BUILDABLE_DECODERS if kind in decoders)


def read_app_identity(manifest_file: Path) -> AppIdentity:
    """The identity `manifest_file` describes.

    Raises:
        AppManifestError: it can't be read, isn't JSON, or a value is missing or impossible.
    """
    try:
        manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        if not isinstance(manifest, dict):
            raise AppManifestError("it must hold one JSON object")
        command = _command_for(manifest.get("id"), "id")
        return AppIdentity(
            title=_title(manifest),
            command=command,
            ports=AppPorts.in_block(_port_base(manifest)),
            components=_components(manifest),
            decoders=_decoders(manifest),
            former_commands=_former_commands(manifest, command),
        )
    except (OSError, ValueError) as error:
        raise AppManifestError(f"{manifest_file}: {error}") from error


def app_identity(platform_root: Path | None = None) -> AppIdentity:
    """The app that mounts `platform_root` (default: the checkout this package is installed from).

    Raises:
        AppManifestError: its manifest is wrong.
    """
    roots = installation_roots(platform_root)
    return read_app_identity(roots.app_root / APP_MANIFEST_FILE_NAME) if roots.is_mounted else STANDALONE_IDENTITY
