"""`SPA_DIST_DIRECTORY`: which web build core and the sections' remotes are served from."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest
from backend.config import resolved_spa_dist_dir, settings
from backend.platform.remote_files import remotes_dir

PLATFORM_ROOT = Path(__file__).resolve().parents[2]


def test_unset_is_the_platforms_own_build(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "spa_dist_directory", "")

    assert resolved_spa_dist_dir() == PLATFORM_ROOT / "frontend" / "spa-dist"
    assert remotes_dir() == PLATFORM_ROOT / "frontend" / "spa-dist" / "remotes"


def test_an_apps_build_replaces_it(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(settings, "spa_dist_directory", str(tmp_path / "spa-dist"))

    assert resolved_spa_dist_dir() == tmp_path / "spa-dist"
    assert remotes_dir() == tmp_path / "spa-dist" / "remotes"


def test_a_relative_folder_is_inside_the_platform(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "spa_dist_directory", "elsewhere/build")

    assert resolved_spa_dist_dir() == PLATFORM_ROOT / "elsewhere" / "build"


def test_core_serves_the_apps_build_with_the_platforms_assets(tmp_path: Path) -> None:
    # A fresh interpreter: core reads the setting once, when it is imported.
    script = (
        "from backend.core.app_sections import REMOTES_DIR, SPA_DIR\n"
        "from backend.core.spa_serving import FRONTEND_ASSETS_DIR\n"
        "print(SPA_DIR, REMOTES_DIR, FRONTEND_ASSETS_DIR, sep='\\n')\n"
    )
    environment = {
        **os.environ,
        "PYTHONPATH": str(PLATFORM_ROOT),
        "SPA_DIST_DIRECTORY": str(tmp_path / "spa-dist"),
        "DB_PATH": str(tmp_path / "sentinel.db"),
    }

    completed = subprocess.run(
        [sys.executable, "-c", script],
        cwd=tmp_path,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 0, completed.stderr
    assert completed.stdout.splitlines()[-3:] == [
        str(tmp_path / "spa-dist"),
        str(tmp_path / "spa-dist" / "remotes"),
        str(PLATFORM_ROOT / "frontend" / "assets"),
    ]
