"""install.sh's command line (task 2.9): help, and the options it refuses before changing anything.

The install itself downloads and builds, so it is not run here, beyond the
steps before the first build, with a stand-in uv and Python; the
`shell-scripts` CI job checks the script with shellcheck.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
INSTALL_SCRIPT = REPO_ROOT / "install.sh"

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="needs bash")


def run_install(*arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", str(INSTALL_SCRIPT), *arguments],
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
        stdin=subprocess.DEVNULL,
    )


def test_is_executable() -> None:
    assert INSTALL_SCRIPT.stat().st_mode & 0o111


@pytest.mark.parametrize("option", ["--help", "-h"])
def test_help_prints_the_usage(option: str) -> None:
    result = run_install(option)

    assert result.returncode == 0
    assert "Usage: ./install.sh [options]" in result.stdout
    assert "--decoders LIST" in result.stdout
    assert "--hotspot" in result.stdout
    assert "--reuse-options" in result.stdout


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        (
            ["--decoders", "aprs,sonar"],
            "unknown decoder: sonar (choose from: aprs ais adsb voice, all, none)",
        ),
        (["--decoders=readsb"], "unknown decoder: readsb"),
        (["--decoders"], "--decoders needs a list"),
        (["--user", "Bad User"], "is not a plain account name"),
        (["--frobnicate"], "unknown option: --frobnicate"),
        (["--reuse-options", "--force"], "--reuse-options must be the only option"),
    ],
)
def test_refuses_bad_options_before_doing_anything(
    arguments: list[str], message: str
) -> None:
    result = run_install(*arguments)

    assert result.returncode == 1
    assert message in result.stderr
    # No step started: each step announces itself with `==>`.
    assert "==>" not in result.stdout + result.stderr


REFUSAL = (
    "Sentinel is already installed from another folder: its services run /elsewhere."
)
SYNC_EXIT_CODE = 42


def write_program(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"#!/bin/sh\n{body}\n")
    path.chmod(0o755)


@pytest.fixture
def stand_in_checkout(tmp_path: Path) -> Path:
    """A checkout whose uv and Python are stand-ins: the Python prints the facts in `facts`, and `uv sync`, the
    first step after them that would change anything, stops the script with its own exit code."""
    checkout = tmp_path / "checkout"
    shutil.copytree(
        REPO_ROOT / "scripts" / "install" / "decoders",
        checkout / "scripts" / "install" / "decoders",
    )
    shutil.copy(INSTALL_SCRIPT, checkout / "install.sh")
    (checkout / "backend").mkdir()
    (checkout / "backend" / ".python-version").write_text("3.12\n")
    python_program = checkout / ".native" / "python" / "python3"
    write_program(python_program, f"cat '{checkout / 'facts'}'")
    write_program(
        checkout / ".native" / "uv" / "uv",
        f"""case "$1 $2" in
    "--version ") . '{checkout}/scripts/install/decoders/pins.env'; echo "uv $UV_VERSION" ;;
    "python find") echo '{python_program}' ;;
    sync*) exit {SYNC_EXIT_CODE} ;;
esac""",
    )
    # The script checks that other accounts can enter every folder above; pytest's own are closed to them.
    write_program(
        tmp_path / "bin" / "stat",
        'case "$2" in %u) id -u ;; *) echo drwxr-xr-x ;; esac',
    )
    return checkout


def run_stand_in(
    checkout: Path, refusal: str, *arguments: str
) -> subprocess.CompletedProcess[str]:
    (checkout / "facts").write_text(
        f"app_root={checkout}\nvirtual_environment={checkout}/backend/.venv\ncommand=sentinel\ntitle=Sentinel\n"
        f"other_folder_refusal={refusal}\ndecoders=aprs\nruns_sdr_manager=1\nshared_sdr_manager=\n"
    )
    return subprocess.run(
        ["bash", str(checkout / "install.sh"), "--yes", *arguments],
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
        stdin=subprocess.DEVNULL,
        env={**os.environ, "PATH": f"{checkout.parent / 'bin'}:{os.environ['PATH']}"},
    )


@pytest.mark.parametrize("arguments", [[], ["--no-service"], ["--no-shim"]])
def test_refuses_to_take_over_an_install_in_another_folder(
    stand_in_checkout: Path, arguments: list[str]
) -> None:
    result = run_stand_in(stand_in_checkout, REFUSAL, *arguments)

    assert result.returncode == 1
    assert REFUSAL in result.stderr
    assert "--no-service --no-shim" in result.stderr
    assert "syncing" not in result.stdout
    assert not (stand_in_checkout / ".native" / "install-options").exists()


@pytest.mark.parametrize(
    ("refusal", "arguments"),
    [(REFUSAL, ["--no-service", "--no-shim"]), ("", [])],
    ids=["only building beside an install", "no other install"],
)
def test_goes_on_when_nothing_would_be_taken_over(
    stand_in_checkout: Path, refusal: str, arguments: list[str]
) -> None:
    result = run_stand_in(stand_in_checkout, refusal, *arguments)

    assert result.returncode == SYNC_EXIT_CODE, result.stderr
    assert "already installed" not in result.stderr
