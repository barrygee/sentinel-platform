"""The systemd units of a native Sentinel on Linux (ADR 0009).

- `sentinel.target`: wanted by `multi-user.target`; every service below is
  `WantedBy=` it and `PartOf=` it, so `systemctl restart sentinel.target`
  restarts the lot and enabling a unit is what switches it on.
- `sentinel-app.service`: the main app, as the `sentinel` user, writing only
  to the data folder.
- `sentinel-sdr-manager-local.service`: SDR Manager local, which needs the USB
  bus (`plugdev`, `char-usb_device`) and udev's netlink socket for hotplug.
  It is not tied to the app, so dongles keep streaming while the app restarts.
- `sentinel-decoder@.service`: one template for every decoder
  (`sentinel-decoder@aprs`), each opt-in. A decoder parses untrusted radio
  traffic with third-party C code, so it may only talk to this machine
  (`IPAddressAllow=localhost`) and writes nowhere.
- `sentinel-decoder@adsb.service.d/sdr-hosts-anywhere.conf`: the one exception.
  The ADS-B decoder reads IQ straight from an SDR Manager's rtl_tcp port, which
  may be on any machine at any address (the LAN, a VPN, a public IP), so it may
  reach every address. It keeps the rest of the template's limits.

An app that mounts the platform puts its own name in place of `sentinel`:
`sentinel-air.target`, `sentinel-air-app.service` (`UnitNames`).

The text is deterministic: the golden tests compare it byte for byte.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from sentinel_app.app_identity import STANDALONE_IDENTITY, AppIdentity
from sentinel_app.service_units.layout import (
    APP_PROCESS,
    DECODER_PROCESS,
    SDR_MANAGER_LOCAL_PROCESS,
    ServiceLayout,
    run_arguments,
)

SYSTEMD_UNIT_DIRECTORY = Path("/etc/systemd/system")
"""Where `systemd_units` files go: the local administrator's units, above any package's."""

ADSB_DROP_IN_FILE = "sdr-hosts-anywhere.conf"


@dataclass(frozen=True)
class UnitNames:
    """The unit files of the app whose command is `prefix`, relative to the unit folder."""

    prefix: str

    @property
    def target(self) -> str:
        return f"{self.prefix}.target"

    @property
    def app(self) -> str:
        return f"{self.prefix}-app.service"

    @property
    def sdr_manager_local(self) -> str:
        return f"{self.prefix}-sdr-manager-local.service"

    @property
    def decoder_template(self) -> str:
        return f"{self.prefix}-decoder@.service"

    @property
    def adsb_any_address_drop_in(self) -> str:
        return f"{self.decoder_instance('adsb')}.d/{ADSB_DROP_IN_FILE}"

    @property
    def files(self) -> tuple[str, ...]:
        """Every file `sentinel install` writes (`systemd_units`' keys)."""
        return (
            self.target,
            self.app,
            self.sdr_manager_local,
            self.decoder_template,
            self.adsb_any_address_drop_in,
        )

    def decoder_instance(self, decoder_kind: str) -> str:
        """The unit to enable for one decoder, e.g. `sentinel-decoder@aprs.service`.

        Raises:
            ValueError: an unknown decoder kind.
        """
        run_arguments(DECODER_PROCESS, decoder_kind)
        return self.decoder_template.replace("@", f"@{decoder_kind}")


RESTART_DELAY_S = 5
"""Long enough that a crash at start can't spin the CPU; short enough to come back quickly."""

APP_STOP_TIMEOUT_S = 30
"""The app's shutdown wakes every module and stops a running `pmtiles extract`; give it time before SIGKILL."""

SYSTEM_SEARCH_PATH = ("/usr/local/bin", "/usr/bin", "/bin")


FILE_HEADER = (
    "# Written by `sentinel install`, which rewrites it on every install and update.\n"
    "# Put local changes in a drop-in (`systemctl edit <unit>`), not here.\n"
)

Directive = tuple[str, str]
Section = tuple[str, Sequence[Directive]]

# Applied to every service. Each process listens on unprivileged ports and
# needs no capability, so it gets none. MemoryDenyWriteExecute is left out:
# Python extension modules that build code at run time (ctypes callbacks,
# cffi) would crash under it.
COMMON_HARDENING: tuple[Directive, ...] = (
    ("NoNewPrivileges", "yes"),
    ("CapabilityBoundingSet", ""),
    ("AmbientCapabilities", ""),
    # The whole file system is read-only except each unit's ReadWritePaths.
    ("ProtectSystem", "strict"),
    # Read-only, not hidden: the checkout may live in a home folder.
    ("ProtectHome", "read-only"),
    ("PrivateTmp", "yes"),
    ("ProtectProc", "invisible"),
    ("ProtectKernelTunables", "yes"),
    ("ProtectKernelModules", "yes"),
    ("ProtectKernelLogs", "yes"),
    ("ProtectControlGroups", "yes"),
    ("ProtectClock", "yes"),
    ("ProtectHostname", "yes"),
    ("RestrictNamespaces", "yes"),
    ("RestrictRealtime", "yes"),
    ("RestrictSUIDSGID", "yes"),
    ("LockPersonality", "yes"),
    ("SystemCallArchitectures", "native"),
    ("UMask", "0027"),
)

INTERNET_ADDRESS_FAMILIES = "AF_UNIX AF_INET AF_INET6"


def escape_value(value: str) -> str:
    """`value` as one systemd word: `%` doubled (no specifier expands), quoted if it holds a space or quote.

    Raises:
        ValueError: `value` holds a line break, which would start a new directive.
    """
    if "\n" in value or "\r" in value:
        raise ValueError(f"a unit value cannot hold a line break: {value!r}")
    escaped = value.replace("%", "%%")
    if any(character in escaped for character in " \t\"'\\"):
        return '"' + escaped.replace("\\", "\\\\").replace('"', '\\"') + '"'
    return escaped


def render_unit(identity: AppIdentity, sections: Sequence[Section]) -> str:
    """The unit file text: the header, then each `[Section]` with its `Key=value` lines."""
    blocks = [
        "\n".join([f"[{name}]", *(f"{key}={value}" for key, value in directives)]) for name, directives in sections
    ]
    return identity.name_commands(FILE_HEADER) + "\n" + "\n\n".join(blocks) + "\n"


def _command_line(layout: ServiceLayout, arguments: Sequence[str]) -> str:
    """`ExecStart`'s value: the escaped `sentinel` path then `arguments`, which are already systemd words."""
    return " ".join([escape_value(str(layout.sentinel_executable)), *arguments])


# `escape_value`'s two forms, the quoted one first.
_EXEC_START_PROGRAM = re.compile(r'^ExecStart=(?:"(?P<quoted>(?:[^"\\]|\\.)*)"|(?P<plain>\S+))', re.MULTILINE)


def unit_program(unit_text: str) -> Path | None:
    """The program a service unit written by `systemd_units` runs, unescaped; None when it names none."""
    match = _EXEC_START_PROGRAM.search(unit_text)
    if match is None:
        return None
    program = match["plain"] or re.sub(r"\\(.)", r"\1", match["quoted"] or "")
    return Path(program.replace("%%", "%")) if program else None


def _environment(layout: ServiceLayout) -> list[Directive]:
    """Where the data and config are, passed explicitly so a moved data folder is still found,
    and a search path with the checkout's own decoder builds first."""
    search_path = ":".join([str(layout.native_binaries), *SYSTEM_SEARCH_PATH])
    variables = {
        "SENTINEL_DATA_DIRECTORY": str(layout.paths.data_directory),
        "SENTINEL_ENV_FILE": str(layout.paths.env_file),
        "PATH": search_path,
    }
    return [("Environment", escape_value(f"{name}={value}")) for name, value in variables.items()]


def _service_section(
    layout: ServiceLayout,
    command: str,
    extra_directives: Sequence[Directive],
) -> Section:
    directives: list[Directive] = [
        ("Type", "exec"),
        ("User", layout.user),
        ("Group", layout.group),
        *_environment(layout),
        ("WorkingDirectory", escape_value(str(layout.paths.data_directory))),
        ("ExecStart", command),
        ("Restart", "always"),
        ("RestartSec", str(RESTART_DELAY_S)),
        *extra_directives,
        *COMMON_HARDENING,
    ]
    return ("Service", directives)


def _unit_section(identity: AppIdentity, description: str, after: str) -> Section:
    """`[Unit]` for one service; `description` follows the app's title."""
    return (
        "Unit",
        [
            ("Description", f"{_escaped_title(identity)} {description}"),
            ("PartOf", UnitNames(identity.command).target),
            ("After", after),
        ],
    )


def _escaped_title(identity: AppIdentity) -> str:
    """The app's title for `Description=`, which expands `%` specifiers but takes quotes and spaces as they are."""
    return identity.title.replace("%", "%%")


def _install_into_target(identity: AppIdentity) -> Section:
    return ("Install", [("WantedBy", UnitNames(identity.command).target)])


def target_unit(identity: AppIdentity = STANDALONE_IDENTITY) -> str:
    """`sentinel.target`: started at boot, and the handle that starts or stops every enabled process."""
    return render_unit(
        identity,
        [
            ("Unit", [("Description", _escaped_title(identity)), ("After", "network.target")]),
            ("Install", [("WantedBy", "multi-user.target")]),
        ],
    )


def app_unit(layout: ServiceLayout) -> str:
    """`sentinel-app.service`: the main app, writing only to the data folder and seeing no devices."""
    identity = layout.identity
    return render_unit(
        identity,
        [
            _unit_section(identity, "main app", "network.target"),
            _service_section(
                layout,
                _command_line(layout, run_arguments(APP_PROCESS)),
                [
                    ("TimeoutStopSec", str(APP_STOP_TIMEOUT_S)),
                    ("ReadWritePaths", escape_value(str(layout.paths.data_directory))),
                    ("PrivateDevices", "yes"),
                    ("RestrictAddressFamilies", INTERNET_ADDRESS_FAMILIES),
                ],
            ),
            _install_into_target(identity),
        ],
    )


def sdr_manager_local_unit(layout: ServiceLayout) -> str:
    """`sentinel-sdr-manager-local.service`: USB dongles through `plugdev`, writing only its own folder."""
    identity = layout.identity
    return render_unit(
        identity,
        [
            _unit_section(identity, "SDR Manager (this machine's dongles)", "network.target"),
            _service_section(
                layout,
                _command_line(layout, run_arguments(SDR_MANAGER_LOCAL_PROCESS)),
                [
                    ("SupplementaryGroups", "plugdev"),
                    ("ReadWritePaths", escape_value(str(layout.sdr_manager_local_data_directory))),
                    # Only USB devices: the dongles, also after one is replugged.
                    ("DevicePolicy", "closed"),
                    ("DeviceAllow", "char-usb_device rw"),
                    # AF_NETLINK: udev's hotplug events, so a replugged dongle is seen.
                    ("RestrictAddressFamilies", f"{INTERNET_ADDRESS_FAMILIES} AF_NETLINK"),
                ],
            ),
            _install_into_target(identity),
        ],
    )


def decoder_template_unit(layout: ServiceLayout) -> str:
    """`sentinel-decoder@.service`: one decoder per instance name, limited to this machine and writing nowhere."""
    identity = layout.identity
    return render_unit(
        identity,
        [
            # After the app: a decoder registers with the hub inside it (and
            # retries, so this only saves a few failed attempts at boot).
            _unit_section(identity, "%i decoder", UnitNames(identity.command).app),
            _service_section(
                layout,
                # `%i` is the instance (the decoder kind); `sentinel run`
                # refuses a kind it does not know.
                _command_line(layout, ("run", DECODER_PROCESS, "%i")),
                [
                    ("PrivateDevices", "yes"),
                    ("IPAddressDeny", "any"),
                    ("IPAddressAllow", "localhost"),
                    ("RestrictAddressFamilies", INTERNET_ADDRESS_FAMILIES),
                ],
            ),
            _install_into_target(identity),
        ],
    )


def adsb_any_address_drop_in(identity: AppIdentity = STANDALONE_IDENTITY) -> str:
    """The ADS-B decoder's drop-in: an allow list wins over the template's `IPAddressDeny=any`, so it may reach
    an SDR Manager at any address."""
    return render_unit(identity, [("Service", [("IPAddressAllow", "any")])])


def systemd_units(layout: ServiceLayout) -> dict[str, str]:
    """Every file to put in `/etc/systemd/system/`, keyed by its path there."""
    names = UnitNames(layout.identity.command)
    sdr_manager_unit = (
        {names.sdr_manager_local: sdr_manager_local_unit(layout)} if layout.with_sdr_manager_local else {}
    )
    return {
        names.target: target_unit(layout.identity),
        names.app: app_unit(layout),
        **sdr_manager_unit,
        names.decoder_template: decoder_template_unit(layout),
        names.adsb_any_address_drop_in: adsb_any_address_drop_in(layout.identity),
    }
