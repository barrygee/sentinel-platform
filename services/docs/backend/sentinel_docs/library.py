"""The getting-started guides the docs service serves, read from markdown files.

An app that mounts the platform can bring one guide of its own
(`docs/getting-started.md` in its root), which is then the only one shown.
Without it the app shows the platform's.

The platform's guides are two step-by-step guides, one per way of running Sentinel:
`docs/getting-started/full-sentinel.md` and
`docs/getting-started/sdr-manager-only.md`. The page in the app and the file
on GitHub are the same text.

They are read on each request: they are small, and it means an edit shows on
the next load with no rebuild or restart.
"""

from __future__ import annotations

from pathlib import Path

from backend.config import settings

GUIDES_FOLDER = "docs/getting-started"

# The key the shell knows an app's own guide by.
APP_GUIDE_KEY = "app"

# The platform's guides in tab order: the key the shell names a tab by, and its file.
GUIDE_FILES: tuple[tuple[str, str], ...] = (
    ("full-sentinel", "full-sentinel.md"),
    ("sdr-manager-only", "sdr-manager-only.md"),
)


class GuidesMissing(RuntimeError):
    """A guide is not where the service was told to find it."""


def docs_source_root() -> Path:
    """The folder holding `docs/`: `DOCS_SOURCE_DIRECTORY`, else the platform checkout's root."""
    if settings.docs_source_directory:
        return Path(settings.docs_source_directory).resolve()
    # services/docs/backend/sentinel_docs/library.py → the platform root, whichever app mounts it.
    return Path(__file__).resolve().parents[4]


def app_guide_file() -> Path | None:
    """The app's own guide (`APP_GUIDE_FILE`), or None when the platform's guides should show.

    SDR Manager-only mode always shows the platform's: it runs none of the
    app's section, and has a guide written for it.
    """
    if settings.sentinel_mode != "full" or not settings.app_guide_file:
        return None
    guide_file = Path(settings.app_guide_file)
    return guide_file if guide_file.exists() else None


def _read_guide(guide_file: Path) -> str:
    """One guide's markdown; raises `GuidesMissing` when it cannot be read."""
    try:
        return guide_file.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as error:
        raise GuidesMissing(f"cannot read {guide_file}: {error}") from error


def read_guides(root: Path, app_guide: Path | None = None) -> dict[str, str]:
    """The guides to show, as markdown keyed by guide: `app_guide` alone, else the platform's in tab order.

    Raises `GuidesMissing` when a guide cannot be read: the shell shows the
    "guide unavailable" page rather than half the tabs, or the wrong app's guide.
    """
    if app_guide is not None:
        return {APP_GUIDE_KEY: _read_guide(app_guide)}
    return {key: _read_guide(root / GUIDES_FOLDER / file_name) for key, file_name in GUIDE_FILES}
