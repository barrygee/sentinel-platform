"""What `install.sh` needs to know about the app it installs, printed as one `name=value` per line.

    python -m sentinel_app.install_facts

It runs before the app's venv exists, on a bare Python with this package's
folder on `PYTHONPATH`, so nothing here may import a third-party package.
"""

from __future__ import annotations

import sys

from sentinel_app.app_identity import AppManifestError, app_identity
from sentinel_app.native_paths import UnsupportedPlatformError, installation_roots
from sentinel_app.service_control.control import service_control_for
from sentinel_app.service_control.former_install import former_controls, other_folder_program
from sentinel_app.service_control.other_folder import refusal_message
from sentinel_app.service_control.sdr_manager_sharing import runs_own_sdr_manager, shared_sdr_manager


def install_facts() -> dict[str, str]:
    """The facts by name. No value can hold a line break: `app_identity` refuses one in the title.

    Raises:
        AppManifestError: the app's manifest is wrong.
        UnsupportedPlatformError: not Linux or macOS.
    """
    roots = installation_roots()
    identity = app_identity()
    control = service_control_for()
    other_program = other_folder_program(control, former_controls(identity), roots.sentinel_program)
    return {
        "app_root": str(roots.app_root),
        "virtual_environment": str(roots.virtual_environment),
        "command": identity.command,
        "former_commands": " ".join(identity.former_commands),
        "title": identity.title,
        "other_folder_refusal": refusal_message(identity.title, other_program) if other_program else "",
        "decoders": " ".join(identity.decoders),
        "runs_sdr_manager": "1" if runs_own_sdr_manager(identity, control) else "0",
        "shared_sdr_manager": shared_sdr_manager(identity, control) or "",
    }


def main() -> int:
    """Print the facts; returns the exit code."""
    try:
        facts = install_facts()
    except (AppManifestError, UnsupportedPlatformError) as error:
        print(error, file=sys.stderr)
        return 1
    for name, value in facts.items():
        print(f"{name}={value}")
    return 0


if __name__ == "__main__":  # pragma: no cover - run by install.sh
    sys.exit(main())
