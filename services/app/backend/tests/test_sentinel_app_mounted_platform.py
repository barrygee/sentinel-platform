"""The platform mounted inside an app: which files belong to the app root and which to the platform.

`native_paths.installation_roots` decides; the launcher, service files,
`sentinel dev`, `sentinel update` and `sentinel doctor` must all follow it.
"""

from __future__ import annotations

import types
from pathlib import Path

import pytest

from sentinel_app import cli, dev_server, native_paths
from sentinel_app.doctor import check_checkout
from sentinel_app.launcher import fixed_environment, native_environment
from sentinel_app.native_paths import (
    APP_MANIFEST_FILE_NAME,
    InstallationRoots,
    default_paths,
    installation_roots,
    installed_checkout,
    native_app_paths,
)
from sentinel_app.service_control.launchd_control import LaunchdControl
from sentinel_app.service_units.layout import ServiceLayout


@pytest.fixture
def app_root(tmp_path: Path) -> Path:
    """An app folder with its manifest and the platform's checkout in `sentinel/`."""
    folder = tmp_path / "sentinel-example"
    (folder / "sentinel" / "backend").mkdir(parents=True)
    (folder / "sentinel" / "backend" / "pyproject.toml").write_text("[project]\n")
    (folder / APP_MANIFEST_FILE_NAME).write_text('{"id": "example", "title": "Sentinel Example", "portBase": 8900}')
    return folder


@pytest.fixture
def platform_root(app_root: Path) -> Path:
    return app_root / "sentinel"


class TestInstallationRoots:
    def test_the_folder_above_is_the_app_root_when_it_has_a_manifest(self, app_root: Path, platform_root: Path) -> None:
        roots = installation_roots(platform_root)

        assert roots == InstallationRoots(platform_root=platform_root, app_root=app_root)
        assert roots.is_mounted

    def test_without_a_manifest_the_platform_is_its_own_app(self, app_root: Path, platform_root: Path) -> None:
        (app_root / APP_MANIFEST_FILE_NAME).unlink()

        roots = installation_roots(platform_root)

        assert roots.app_root == platform_root
        assert not roots.is_mounted

    def test_a_folder_named_like_the_manifest_does_not_count(self, app_root: Path, platform_root: Path) -> None:
        (app_root / APP_MANIFEST_FILE_NAME).unlink()
        (app_root / APP_MANIFEST_FILE_NAME).mkdir()

        assert not installation_roots(platform_root).is_mounted

    def test_only_the_folder_directly_above_is_looked_at(self, app_root: Path) -> None:
        nested_platform = app_root / "vendor" / "sentinel"
        nested_platform.mkdir(parents=True)

        assert installation_roots(nested_platform).app_root == nested_platform

    def test_a_manifest_inside_the_platform_does_not_make_it_mounted(self, tmp_path: Path) -> None:
        (tmp_path / "platform").mkdir()
        (tmp_path / "platform" / APP_MANIFEST_FILE_NAME).write_text("{}")

        assert not installation_roots(tmp_path / "platform").is_mounted

    def test_by_default_uses_the_checkout_this_package_is_in(self) -> None:
        assert installation_roots().platform_root == installed_checkout()

    def test_a_mounted_platforms_venv_and_web_build_are_the_apps(self, app_root: Path, platform_root: Path) -> None:
        roots = installation_roots(platform_root)

        assert roots.virtual_environment == app_root / ".venv"
        assert roots.spa_dist_directory == app_root / "spa-dist"

    def test_a_standalone_platform_keeps_its_own(self, tmp_path: Path) -> None:
        roots = installation_roots(tmp_path)

        assert roots.virtual_environment == tmp_path / "backend" / ".venv"
        assert roots.spa_dist_directory == tmp_path / "frontend" / "spa-dist"


class TestEverythingFollowsTheRoots:
    @pytest.fixture
    def mounted_install(self, platform_root: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        """This package behaves as if it were installed from the mounted platform."""
        monkeypatch.setattr(native_paths, "installed_checkout", lambda: platform_root)

    @pytest.mark.usefixtures("mounted_install")
    def test_settings_data_and_logs_are_in_the_app_root(self, app_root: Path) -> None:
        assert native_app_paths({}, "darwin") == default_paths("darwin", app_root)

    @pytest.mark.usefixtures("mounted_install")
    def test_launchd_logs_are_in_the_app_root(self, app_root: Path, tmp_path: Path) -> None:
        assert LaunchdControl(tmp_path, user_id=lambda: 501).log_directory == app_root / "logs"

    def test_the_launcher_serves_the_apps_web_build_and_the_platforms_docs(
        self, app_root: Path, platform_root: Path
    ) -> None:
        environment = fixed_environment(default_paths("darwin", app_root), platform_root, 8080)

        assert environment["SPA_DIST_DIRECTORY"] == str(app_root / "spa-dist")
        assert environment["DOCS_SOURCE_DIRECTORY"] == str(platform_root)

    def test_the_launcher_says_where_the_apps_own_guide_goes(self, app_root: Path, platform_root: Path) -> None:
        paths = default_paths("darwin", app_root)

        environment = native_environment(paths, {"APP_GUIDE_FILE": "/elsewhere.md"}, platform_root, 8900)

        assert environment["APP_GUIDE_FILE"] == str(app_root / "docs" / "getting-started.md")

    def test_a_standalone_platform_has_no_app_guide(self, tmp_path: Path) -> None:
        environment = fixed_environment(default_paths("darwin", tmp_path), tmp_path, 8080)

        assert environment["APP_GUIDE_FILE"] == ""

    def test_the_launcher_passes_on_the_apps_name_whatever_the_env_file_says(
        self, app_root: Path, platform_root: Path
    ) -> None:
        paths = default_paths("darwin", app_root)

        environment = native_environment(paths, {"APP_TITLE": "Something else"}, platform_root, 8900)

        assert environment["APP_TITLE"] == "Sentinel Example"

    def test_the_launcher_calls_a_standalone_platform_sentinel(self, tmp_path: Path) -> None:
        environment = native_environment(default_paths("darwin", tmp_path), {}, tmp_path, 8080)

        assert environment["APP_TITLE"] == "Sentinel"

    def test_the_launcher_serves_a_standalone_platforms_own_web_build(self, tmp_path: Path) -> None:
        environment = fixed_environment(default_paths("darwin", tmp_path), tmp_path, 8080)

        assert environment["SPA_DIST_DIRECTORY"] == str(tmp_path / "frontend" / "spa-dist")

    def test_services_run_from_the_apps_venv_with_the_platforms_binaries(
        self, app_root: Path, platform_root: Path
    ) -> None:
        layout = ServiceLayout(platform_root, default_paths("linux", app_root))

        assert layout.sentinel_executable == app_root / ".venv" / "bin" / "sentinel"
        assert platform_root in layout.native_binaries.parents

    def test_dev_data_is_in_the_app_root_and_the_code_from_the_platform(
        self, app_root: Path, platform_root: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        prepared: list[tuple[Path, Path]] = []
        monkeypatch.delenv(native_paths.DATA_DIRECTORY_VARIABLE, raising=False)
        monkeypatch.setattr(dev_server, "find_checkout", lambda: platform_root)

        class StopAfterPrepare(Exception):
            """Ends `run_dev` before it would serve anything."""

        def record_prepare(data_directory: Path, port: int, checkout: Path) -> None:
            prepared.append((data_directory, checkout))
            raise StopAfterPrepare

        monkeypatch.setattr(dev_server, "prepare_dev_process", record_prepare)

        with pytest.raises(StopAfterPrepare):
            dev_server.run_dev("127.0.0.1", 9180, None, False, 9000)

        assert prepared == [(app_root / ".dev-data", platform_root)]

    def test_update_runs_in_the_app_root(
        self, app_root: Path, platform_root: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        updated_folders: list[Path] = []
        monkeypatch.setattr(cli, "find_checkout", lambda: platform_root)
        monkeypatch.setattr(cli, "run_update", lambda context: updated_folders.append(context.checkout) or 0)

        assert cli.main(["update"]) == 0
        assert updated_folders == [app_root]

    def test_doctor_points_a_missing_venv_at_the_apps_installer(self, app_root: Path, platform_root: Path) -> None:
        context = types.SimpleNamespace(checkout=platform_root, paths=default_paths("darwin", app_root), is_linux=False)

        result = check_checkout(context)  # type: ignore[arg-type]

        assert result.outcome == "problem"
        assert result.detail == f"{app_root / '.venv' / 'bin' / 'sentinel'} is missing"
        assert result.fix == f"Run {app_root / 'install.sh'}"
