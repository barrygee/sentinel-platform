"""Refusing to take over an install in another folder (`sentinel_app.service_control.other_folder`).

The programs are real files, as the check asks the file system whether two
paths are the same file.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from sentinel_app.service_control.other_folder import program_in_another_folder, refusal_message


class InstalledProgram:
    """A service manager whose app service runs `program`."""

    def __init__(self, program: Path | None) -> None:
        self.program = program

    def installed_program(self) -> Path | None:
        return self.program


def make_program(folder: Path) -> Path:
    program = folder / ".venv" / "bin" / "sentinel"
    program.parent.mkdir(parents=True)
    program.touch()
    return program


def program_path(folder: Path) -> Path:
    return folder / ".venv" / "bin" / "sentinel"


def test_nothing_installed_takes_nothing_over(tmp_path: Path) -> None:
    assert program_in_another_folder(InstalledProgram(None), make_program(tmp_path)) is None


def test_an_install_in_another_folder_is_found(tmp_path: Path) -> None:
    installed = make_program(tmp_path / "first")
    own = make_program(tmp_path / "second")

    assert program_in_another_folder(InstalledProgram(installed), own) == installed


def test_it_is_found_before_this_folder_has_a_venv(tmp_path: Path) -> None:
    installed = make_program(tmp_path / "first")

    assert program_in_another_folder(InstalledProgram(installed), program_path(tmp_path / "second")) == installed


def test_reinstalling_in_the_same_folder_is_not_another_one(tmp_path: Path) -> None:
    program = make_program(tmp_path)

    assert program_in_another_folder(InstalledProgram(program), program) is None


def test_the_same_folder_through_a_symlink_is_not_another_one(tmp_path: Path) -> None:
    own = make_program(tmp_path / "real")
    (tmp_path / "link").symlink_to(tmp_path / "real")

    assert program_in_another_folder(InstalledProgram(program_path(tmp_path / "link")), own) is None


def test_a_folder_that_was_moved_or_deleted_does_not_count(tmp_path: Path) -> None:
    own = make_program(tmp_path / "new")

    assert program_in_another_folder(InstalledProgram(program_path(tmp_path / "old")), own) is None


@pytest.fixture
def closed_program(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A program this account can't look at, as in a folder closed to it. Faked, since root could look anyway."""
    program = make_program(tmp_path / "closed")
    real_stat = os.stat

    def stat(path, *arguments, **options):
        if Path(path) == program:
            raise PermissionError(13, "Permission denied", str(path))
        return real_stat(path, *arguments, **options)

    monkeypatch.setattr(os, "stat", stat)
    monkeypatch.setattr(Path, "stat", lambda path, *, follow_symlinks=True: stat(path, follow_symlinks=follow_symlinks))
    return program


def test_a_program_in_a_closed_folder_still_counts(tmp_path: Path, closed_program: Path) -> None:
    own = make_program(tmp_path / "own")

    assert program_in_another_folder(InstalledProgram(closed_program), own) == closed_program


def test_a_closed_program_at_this_folders_own_path_is_not_another_one(closed_program: Path) -> None:
    assert program_in_another_folder(InstalledProgram(closed_program), closed_program) is None


def test_the_refusal_names_the_other_install_and_both_ways_on_in_one_line() -> None:
    message = refusal_message("Sentinel Air", Path("/opt/air/.venv/bin/sentinel"))

    assert message.startswith("Sentinel Air is already installed from another folder")
    assert "`/opt/air/.venv/bin/sentinel update`" in message
    assert "`/opt/air/.venv/bin/sentinel uninstall --keep-data`" in message
    assert "\n" not in message
