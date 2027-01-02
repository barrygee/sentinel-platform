"""What `install.sh` is told about the app (`sentinel_app.install_facts`)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from sentinel_app import install_facts, native_paths
from sentinel_app.app_identity import AppIdentity
from sentinel_app.native_paths import APP_MANIFEST_FILE_NAME, installed_checkout
from sentinel_app.service_control import former_install


class FakeControl:
    def __init__(self, owner: str | None, program: Path | None = None) -> None:
        self.owner = owner
        self.program = program

    def sdr_manager_owner(self) -> str | None:
        return self.owner

    def installed_program(self) -> Path | None:
        return self.program


@pytest.fixture
def platform_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    platform = tmp_path / "sentinel"
    platform.mkdir()
    monkeypatch.setattr(native_paths, "installed_checkout", lambda: platform)
    return platform


def mount_in_air(platform_root: Path, **changes: object) -> None:
    manifest = {"id": "air", "title": "Sentinel = Air", "portBase": 8110, "decoders": ["adsb", "aprs"], **changes}
    (platform_root.parent / APP_MANIFEST_FILE_NAME).write_text(json.dumps(manifest))


def printed_facts(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    owner: str | None = None,
    program: Path | None = None,
) -> list[str]:
    monkeypatch.setattr(install_facts, "service_control_for", lambda: FakeControl(owner, program))
    assert install_facts.main() == 0
    return capsys.readouterr().out.splitlines()


def test_a_mounted_app_is_described_by_its_manifest(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    mount_in_air(platform_root)

    assert printed_facts(monkeypatch, capsys) == [
        f"app_root={platform_root.parent}",
        f"virtual_environment={platform_root.parent / '.venv'}",
        "command=sentinel-air",
        "former_commands=",
        "title=Sentinel = Air",
        "other_folder_refusal=",
        "decoders=aprs adsb",
        "runs_sdr_manager=1",
        "shared_sdr_manager=",
    ]


def test_an_install_in_another_folder_is_refused_in_one_line(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    mount_in_air(platform_root)
    installed = tmp_path / "first"
    installed.touch()

    facts = printed_facts(monkeypatch, capsys, program=installed)

    refusals = [fact for fact in facts if fact.startswith("other_folder_refusal=")]
    assert len(refusals) == 1
    assert refusals[0].startswith("other_folder_refusal=Sentinel = Air is already installed from another folder")
    assert str(installed) in refusals[0]
    # One line per fact, so the refusal can't spill into the next.
    assert all("=" in fact for fact in facts)


def test_a_renamed_app_still_owns_the_sdr_manager_it_ran_before(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    mount_in_air(platform_root, id="sentinel", formerIds=["suite", "all"])

    facts = printed_facts(monkeypatch, capsys, "sentinel-suite")

    assert "command=sentinel" in facts
    assert "former_commands=sentinel-suite sentinel-all" in facts
    assert facts[-2:] == ["runs_sdr_manager=1", "shared_sdr_manager="]


def test_an_install_under_a_former_name_in_another_folder_is_refused(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    mount_in_air(platform_root, id="sentinel", formerIds=["suite"])
    installed = tmp_path / "first"
    installed.touch()

    def former_control(identity: AppIdentity) -> FakeControl:
        assert identity.command == "sentinel-suite"
        return FakeControl(None, installed)

    monkeypatch.setattr(former_install, "service_control_for", former_control)

    refusals = [fact for fact in printed_facts(monkeypatch, capsys) if fact.startswith("other_folder_refusal=")]
    assert str(installed) in refusals[0]


def test_another_apps_sdr_manager_is_shared(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    mount_in_air(platform_root)

    assert printed_facts(monkeypatch, capsys, "sentinel")[-2:] == ["runs_sdr_manager=0", "shared_sdr_manager=sentinel"]


def test_an_app_without_a_radio_runs_and_shares_none(
    platform_root: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    mount_in_air(platform_root, components=["space"])

    assert printed_facts(monkeypatch, capsys, "sentinel")[-2:] == ["runs_sdr_manager=0", "shared_sdr_manager="]


def test_a_wrong_manifest_is_explained(platform_root: Path, capsys: pytest.CaptureFixture[str]) -> None:
    mount_in_air(platform_root, id="Air")

    assert install_facts.main() == 1
    assert '"id" must be' in capsys.readouterr().err


def test_it_needs_only_the_standard_library() -> None:
    """install.sh runs it before the venv exists: `-S` leaves out every installed package."""
    checkout = installed_checkout()
    result = subprocess.run(
        [sys.executable, "-S", "-P", "-m", "sentinel_app.install_facts"],
        env={**os.environ, "PYTHONPATH": str(checkout / "services" / "app" / "backend")},
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert f"app_root={checkout}" in result.stdout
