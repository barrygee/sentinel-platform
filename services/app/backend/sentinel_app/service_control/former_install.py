"""Carrying an install over from a name the app used to have (`formerIds` in its manifest).

Service names come from the app's id, so renaming an app would leave its old
services installed beside the new ones, on the same ports and the same data.
`sentinel install` replaces them instead: it stops them, installs the new ones
with the same decoders switched on, and only then removes the old files, so an
install that fails part-way can be run again without losing anything.
"""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

from sentinel_app.app_identity import AppIdentity
from sentinel_app.service_control.control import ServiceControl, service_control_for
from sentinel_app.service_control.other_folder import program_in_another_folder


def former_controls(identity: AppIdentity) -> tuple[ServiceControl, ...]:
    """What drives the services `identity`'s app had under each former name, installed or not."""
    return tuple(service_control_for(identity=former) for former in identity.under_former_names())


def other_folder_program(control: ServiceControl, formers: Sequence[ServiceControl], own_program: Path) -> Path | None:
    """`program_in_another_folder`, for the app under its name now and each former one."""
    for candidate in (control, *formers):
        if program := program_in_another_folder(candidate, own_program):
            return program
    return None


def stop_former_services(formers: Sequence[ServiceControl]) -> list[str]:
    """Stop the services installed under former names; returns the decoders they had switched on."""
    decoder_kinds: set[str] = set()
    for former in formers:
        if former.is_installed():
            decoder_kinds.update(former.enabled_decoder_kinds())
            former.stop()
    return sorted(decoder_kinds)


def remove_former_services(formers: Sequence[ServiceControl]) -> list[Path]:
    """Unregister the services installed under former names; returns the files removed."""
    return [removed for former in formers if former.is_installed() for removed in former.uninstall()]
