"""GET /api/documentation/guides (`sentinel_docs`): the app's own guide, or else the platform's two."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sentinel_docs.library import docs_source_root

from backend.config import settings
from tests.in_process_app import app

GUIDES_URL = "/api/documentation/guides"
PLATFORM_ROOT = Path(__file__).resolve().parents[2]
PLATFORM_GUIDES = {
    "full-sentinel": "# Full Sentinel\n",
    "sdr-manager-only": "# SDR Manager only\n",
}


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def platform_guides(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The platform's guides folder, with short guides; the app has none of its own yet."""
    guides_folder = tmp_path / "platform" / "docs" / "getting-started"
    guides_folder.mkdir(parents=True)
    for guide_key, markdown in PLATFORM_GUIDES.items():
        (guides_folder / f"{guide_key}.md").write_text(markdown, encoding="utf-8")
    monkeypatch.setattr(settings, "docs_source_directory", str(tmp_path / "platform"))
    monkeypatch.setattr(settings, "app_guide_file", "")
    monkeypatch.setattr(settings, "sentinel_mode", "full")
    return guides_folder


@pytest.fixture
def app_guide(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Where the app's guide goes, as the launcher sets it; the file is not there yet."""
    guide_file = tmp_path / "getting-started.md"
    monkeypatch.setattr(settings, "app_guide_file", str(guide_file))
    return guide_file


class TestPlatformGuides:
    def test_shown_in_tab_order_when_no_app_mounts_the_platform(
        self, client: TestClient
    ) -> None:
        response = client.get(GUIDES_URL)

        assert response.status_code == 200
        assert list(response.json()["guides"].items()) == list(PLATFORM_GUIDES.items())
        assert response.headers["cache-control"] == "no-cache"

    def test_shown_when_the_app_has_no_guide(
        self, client: TestClient, app_guide: Path
    ) -> None:
        assert not app_guide.exists()

        assert client.get(GUIDES_URL).json() == {"guides": PLATFORM_GUIDES}

    def test_shown_in_sdr_manager_only_mode_whatever_the_app_has(
        self, client: TestClient, app_guide: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        app_guide.write_text("# Sentinel Example\n", encoding="utf-8")
        monkeypatch.setattr(settings, "sentinel_mode", "sdr-manager-local-only")

        assert client.get(GUIDES_URL).json() == {"guides": PLATFORM_GUIDES}

    def test_one_missing_is_unavailable_without_saying_where(
        self, client: TestClient, platform_guides: Path
    ) -> None:
        (platform_guides / "sdr-manager-only.md").unlink()

        response = client.get(GUIDES_URL)

        assert response.status_code == 503
        assert str(platform_guides) not in response.text

    def test_come_from_the_checkout_by_default(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(settings, "docs_source_directory", "")

        assert docs_source_root() == PLATFORM_ROOT


class TestAppGuide:
    def test_replaces_the_platforms_guides(
        self, client: TestClient, app_guide: Path
    ) -> None:
        app_guide.write_text("# Sentinel Example ✓\n", encoding="utf-8")

        assert client.get(GUIDES_URL).json() == {
            "guides": {"app": "# Sentinel Example ✓\n"}
        }

    def test_an_edit_shows_on_the_next_load(
        self, client: TestClient, app_guide: Path
    ) -> None:
        app_guide.write_text("# Before\n", encoding="utf-8")
        client.get(GUIDES_URL)
        app_guide.write_text("# After\n", encoding="utf-8")

        assert client.get(GUIDES_URL).json() == {"guides": {"app": "# After\n"}}

    def test_an_unreadable_one_is_unavailable_not_the_platforms(
        self, client: TestClient, app_guide: Path
    ) -> None:
        # A folder, not a file without permissions: root can read those.
        app_guide.mkdir()

        response = client.get(GUIDES_URL)

        assert response.status_code == 503
        assert str(app_guide) not in response.text

    def test_one_that_is_not_utf8_is_unavailable(
        self, client: TestClient, app_guide: Path
    ) -> None:
        app_guide.write_bytes(b"# Caf\xe9\n")

        assert client.get(GUIDES_URL).status_code == 503
