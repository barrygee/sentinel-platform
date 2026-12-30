"""Whether this app's services already belong to an install in another folder.

An app's service names come from its id, so every copy of it on a machine has
the same ones. Installing a second copy would point the first one's services at
the second folder, with different data, and leave the first folder's command
controlling the second install. So `install` refuses.
"""

from __future__ import annotations

from pathlib import Path

from sentinel_app.service_control.control import ServiceControl


def _is_present(program: Path) -> bool:
    """Whether `program` is still there. One in a folder closed to this account counts: something installed it."""
    try:
        return program.is_file()
    except PermissionError:
        return True


def program_in_another_folder(control: ServiceControl, own_program: Path) -> Path | None:
    """The `sentinel` program the installed services run, when it isn't `own_program`; None when installing here
    takes nothing over.

    A program that no longer exists doesn't count, so a folder that was moved or
    deleted can be installed again from where it is now.
    """
    installed_program = control.installed_program()
    if installed_program is None or not _is_present(installed_program):
        return None
    try:
        # The same file, not the same text: a path may go through a symlink, or differ in case on macOS.
        is_own = installed_program.samefile(own_program)
    except OSError:
        # `own_program` isn't there yet (install.sh asks before it makes the venv), or can't be looked at.
        is_own = installed_program == own_program
    return None if is_own else installed_program


def refusal_message(title: str, installed_program: Path) -> str:
    """Why `install` stopped, and how to go on, on one line (`install.sh` reads it as one)."""
    return (
        f"{title} is already installed from another folder: its services run {installed_program}. "
        f"To update that install, run `{installed_program} update`. To replace it with this folder, first run "
        f"`{installed_program} uninstall --keep-data` (with sudo on Linux), then install again. The existing install was not changed."
    )
