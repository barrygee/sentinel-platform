"""Which app runs this machine's SDR Manager: one does, and the others connect to it as an SDR host.

An app that uses no radio needs none. Of those that do, the first installed
runs it, and keeps it however often it is reinstalled. Going by the installed
service files, not by whether port 8000 answers, keeps the choice the same
while that SDR Manager is stopped. One this app ran under a former name is its own.
"""

from __future__ import annotations

from sentinel_app.app_identity import AppIdentity
from sentinel_app.service_control.control import ServiceControl


def shared_sdr_manager(identity: AppIdentity, control: ServiceControl) -> str | None:
    """The command of the other app whose SDR Manager `identity`'s app should use, if that is how it gets one."""
    owner = control.sdr_manager_owner()
    is_own = owner in (identity.command, *identity.former_commands)
    return owner if identity.uses_radio and not is_own else None


def runs_own_sdr_manager(identity: AppIdentity, control: ServiceControl) -> bool:
    """Whether `identity`'s app runs, or on installing should run, this machine's SDR Manager."""
    return identity.uses_radio and shared_sdr_manager(identity, control) is None
