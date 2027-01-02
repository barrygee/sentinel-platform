"""The main app's parts tagged by component, and the app built from a chosen set (sentinel_app.composition).

No section is installed in this repo, so the tests that need one put stand-in
packages in its place (`every_section_installed`). The real sections, together,
are the main app's to test.
"""

from __future__ import annotations

import logging
import sys
from types import ModuleType

import pytest
from backend.core import spa_serving
from backend.core.app import CORE_LIFECYCLES, core_routers
from backend.core.service_registry import ServiceRegistry
from backend.platform.lifecycle import ModuleLifecycle
from backend.platform.service_manifest import ServiceManifest
from fastapi import APIRouter
from fastapi.testclient import TestClient
from sentinel_docs import module as docs_module
from sentinel_docs import router as docs_router
from sentinel_radio import module as radio_module
from sentinel_radio.routers import radios as radio_radios_router
from sentinel_sdr_manager_remote import module as sdr_manager_remote_module
from sentinel_sdr_manager_remote.routers import ROUTERS as SDR_MANAGER_REMOTE_ROUTERS

from sentinel_app import composition
from sentinel_app.components import ALL_COMPONENTS, COMPONENT_PACKAGES
from sentinel_app.composition import (
    LIFECYCLE_ORDER,
    MANIFEST_ORDER,
    ROUTER_ORDER,
    create_sentinel_app,
    lifecycles_for,
    load_lifecycles,
    load_manifests,
    manifests_for,
    routers_for,
    tagged_routers,
)

NO_COMPONENTS: frozenset[str] = frozenset()
PLATFORM_COMPONENTS = frozenset({"radio", "docs", "sdr-manager-remote"})
SECTIONS = ALL_COMPONENTS - PLATFORM_COMPONENTS


def install_only(monkeypatch: pytest.MonkeyPatch, components: frozenset[str]) -> None:
    """Make the composer see exactly `components` as installed, and reload the parts it keeps."""
    monkeypatch.setattr(composition, "INSTALLED_COMPONENTS", components)
    monkeypatch.setattr(composition, "TAGGED_LIFECYCLES", load_lifecycles())
    monkeypatch.setattr(composition, "TAGGED_MANIFESTS", load_manifests())


def stand_in_section(monkeypatch: pytest.MonkeyPatch, section_id: str) -> None:
    """Put an importable package for `section_id` in place, with the parts the composer's tables name."""
    package_name = COMPONENT_PACKAGES[section_id]
    package = ModuleType(package_name)
    package.__path__ = []  # marks it as a package
    monkeypatch.setitem(sys.modules, package_name, package)

    parts = ModuleType(f"{package_name}.module")
    parts.lifecycle = ModuleLifecycle(name=section_id)
    parts.manifest = ServiceManifest(
        id=section_id,
        kind="section",
        version="0",
        internal_url="http://core.invalid",
    )
    monkeypatch.setitem(sys.modules, parts.__name__, parts)
    monkeypatch.setattr(package, "module", parts, raising=False)

    for component_id, router_source in ROUTER_ORDER:
        if component_id != section_id:
            continue
        module_name = router_source.partition(":")[0]
        router_name = module_name.rpartition(".")[2]
        router_module = ModuleType(module_name)
        router_module.router = APIRouter()
        router_module.router.add_api_route(f"/api/{section_id}/{router_name}", lambda: "answered")
        monkeypatch.setitem(sys.modules, module_name, router_module)
        monkeypatch.setattr(package, router_name, router_module, raising=False)


@pytest.fixture()
def no_section_installed(monkeypatch) -> None:
    """Only the parts this repo holds, as in its own venv."""
    install_only(monkeypatch, PLATFORM_COMPONENTS)


@pytest.fixture()
def every_section_installed(monkeypatch) -> None:
    """Every component importable, the sections as stand-ins."""
    for section_id in SECTIONS:
        stand_in_section(monkeypatch, section_id)
    install_only(monkeypatch, ALL_COMPONENTS)


@pytest.fixture()
def fresh_registry(monkeypatch) -> ServiceRegistry:
    """A registry of the test's own, so building an app doesn't re-register into the suite's."""
    registry = ServiceRegistry()
    monkeypatch.setattr(composition, "registry", registry)
    return registry


class TestOrderTables:
    def test_every_component_has_one_manifest_and_at_least_one_router(self):
        assert sorted(MANIFEST_ORDER) == sorted(ALL_COMPONENTS)
        assert {component_id for component_id, _source in ROUTER_ORDER} == ALL_COMPONENTS | {None}

    def test_every_component_but_the_docs_has_one_lifecycle(self):
        assert sorted(LIFECYCLE_ORDER) == sorted(ALL_COMPONENTS - {"docs"})

    def test_routers_are_named_inside_their_own_components_package(self):
        for component_id, router_source in ROUTER_ORDER:
            if component_id is not None:
                assert router_source.startswith(f"{COMPONENT_PACKAGES[component_id]}.")

    def test_the_run_order_is_the_one_sentinel_has_always_used(self):
        # Load-bearing (see the comments in composition.py), so spelled out rather than derived.
        assert LIFECYCLE_ORDER == ("sdr", "space", "radio", "sdr-manager-remote", "comms", "sea", "air")
        assert MANIFEST_ORDER == ("air", "space", "sea", "comms", "sdr", "radio", "docs", "sdr-manager-remote")


@pytest.mark.usefixtures("no_section_installed")
class TestWithNoSectionInstalled:
    def test_loads_core_and_the_platforms_lifecycles(self):
        assert load_lifecycles() == (
            *((None, lifecycle) for lifecycle in CORE_LIFECYCLES),
            ("radio", radio_module.lifecycle),
            ("sdr-manager-remote", sdr_manager_remote_module.lifecycle),
        )

    def test_loads_the_platforms_manifests(self):
        assert load_manifests() == (
            ("radio", radio_module.manifest),
            ("docs", docs_module.manifest),
            ("sdr-manager-remote", sdr_manager_remote_module.manifest),
        )

    def test_keeps_cores_routers_in_order_and_skips_the_sections(self):
        routers = tagged_routers()

        assert [router for tag, router in routers if tag is None] == core_routers()
        assert {tag for tag, _router in routers} == PLATFORM_COMPONENTS | {None}

    def test_adds_each_router_of_a_component_that_names_several_at_once(self):
        remote_routers = [router for tag, router in tagged_routers() if tag == "sdr-manager-remote"]

        assert len(remote_routers) > 1
        assert remote_routers == list(SDR_MANAGER_REMOTE_ROUTERS)

    def test_asking_for_every_component_runs_what_is_there(self, fresh_registry, caplog):
        with caplog.at_level(logging.INFO, logger=composition.logger.name):
            app = create_sentinel_app(ALL_COMPONENTS)

        assert {service.manifest.id for service in fresh_registry.services()} == PLATFORM_COMPONENTS
        assert "not installed, so left out: air, comms, sdr, sea, space" in caplog.messages
        assert TestClient(app).get("/api/documentation/guides").status_code == 200

    def test_says_nothing_when_every_chosen_component_is_installed(self, fresh_registry, caplog):
        with caplog.at_level(logging.INFO, logger=composition.logger.name):
            create_sentinel_app(PLATFORM_COMPONENTS)

        assert not [message for message in caplog.messages if "not installed" in message]


class TestABrokenPackage:
    def test_an_installed_section_that_fails_to_import_is_not_skipped(self, monkeypatch):
        # None in sys.modules makes the import raise, as a broken install would.
        monkeypatch.setitem(sys.modules, "sentinel_air", None)
        monkeypatch.setattr(composition, "INSTALLED_COMPONENTS", frozenset({"air"}))

        with pytest.raises(ModuleNotFoundError):
            load_lifecycles()
        with pytest.raises(ModuleNotFoundError):
            load_manifests()
        with pytest.raises(ModuleNotFoundError):
            tagged_routers()


@pytest.mark.usefixtures("every_section_installed")
class TestWithEverySectionInstalled:
    def test_loads_every_lifecycle_after_cores_in_the_run_order(self):
        assert [tag for tag, _lifecycle in load_lifecycles()] == [None] * len(CORE_LIFECYCLES) + list(LIFECYCLE_ORDER)

    def test_tags_each_manifest_with_its_own_service_id_in_order(self):
        manifests = load_manifests()

        assert [tag for tag, _manifest in manifests] == list(MANIFEST_ORDER)
        assert [manifest.id for _tag, manifest in manifests] == list(MANIFEST_ORDER)

    def test_interleaves_the_sections_routers_in_route_matching_order(self):
        tags = [tag for tag, _router in tagged_routers()]

        expected_tags: list[str | None] = []
        for component_id, _source in ROUTER_ORDER:
            repeats = len(SDR_MANAGER_REMOTE_ROUTERS) if component_id == "sdr-manager-remote" else 1
            expected_tags += [component_id] * repeats
        assert tags == expected_tags
        # The hub and the SDR section share /api/sdr/: the radios router goes first.
        assert tags.index("radio") < tags.index("sdr") < len(tags) - 1 - tags[::-1].index("radio")

    def test_lifecycles_keep_the_run_order_of_what_is_chosen(self):
        chosen = lifecycles_for(frozenset({"air", "radio", "sdr"}))

        assert chosen[: len(CORE_LIFECYCLES)] == CORE_LIFECYCLES
        assert [lifecycle.name for lifecycle in chosen[len(CORE_LIFECYCLES) :]] == [
            "sdr",
            radio_module.lifecycle.name,
            "air",
        ]

    def test_no_components_leaves_only_cores_parts(self):
        assert lifecycles_for(NO_COMPONENTS) == CORE_LIFECYCLES
        assert manifests_for(NO_COMPONENTS) == ()
        assert routers_for(NO_COMPONENTS) == core_routers()

    def test_the_docs_add_no_lifecycle(self):
        assert lifecycles_for(frozenset({"docs"})) == CORE_LIFECYCLES

    def test_manifests_keep_the_registration_order_of_what_is_chosen(self):
        assert [manifest.id for manifest in manifests_for(frozenset({"docs", "air"}))] == ["air", "docs"]

    def test_routers_leave_out_the_components_that_are_off(self):
        routers = routers_for(frozenset({"docs"}))

        assert docs_router.router in routers
        assert radio_radios_router.router not in routers
        assert len(routers) == len(core_routers()) + 1


@pytest.mark.usefixtures("every_section_installed")
class TestCreateSentinelApp:
    def test_registers_only_the_chosen_services_as_core(self, fresh_registry):
        create_sentinel_app(frozenset({"docs", "sdr"}))

        registered = fresh_registry.services()
        assert {service.manifest.id for service in registered} == {"docs", "sdr"}
        assert {service.instance_id for service in registered} == {"core"}

    def test_registers_nothing_with_no_components(self, fresh_registry):
        create_sentinel_app(NO_COMPONENTS)

        assert fresh_registry.services() == []

    def test_builds_core_with_the_chosen_parts_and_the_section_remotes(self, fresh_registry, monkeypatch):
        built_with: dict = {}

        def record_options(**options):
            built_with.update(options)
            return object()

        monkeypatch.setattr(composition, "create_core_app", record_options)
        chosen_components = frozenset({"radio", "air"})

        create_sentinel_app(chosen_components)

        assert built_with == {
            "routers": routers_for(chosen_components),
            "lifecycles": lifecycles_for(chosen_components),
            "serve_section_remotes": True,
            "withheld_section_remotes": ALL_COMPONENTS - chosen_components,
        }

    def test_serves_the_chosen_components_routes_and_not_the_others(self, fresh_registry):
        app = create_sentinel_app(frozenset({"air"}))

        paths = {getattr(route, "path", "") for route in app.routes}
        assert {"/api/air/router", "/api/air/adsb_source_router"} <= paths
        assert not {route.path for route in docs_router.router.routes} & paths
        assert "/api/app/mode" in paths
        assert "/remotes" in paths

    def test_withholds_the_ui_remotes_of_the_components_left_out(self, fresh_registry, monkeypatch, tmp_path):
        # Built remotes for a component left out (air), one chosen but not
        # installed (sea), one that runs (sdr), and one that is no component at
        # all (SDR Manager on this machine, its own process).
        install_only(monkeypatch, ALL_COMPONENTS - {"sea"})
        remotes_dir = tmp_path / "remotes"
        for remote_id in ("air", "sea", "sdr", "sdr-manager-local"):
            (remotes_dir / remote_id).mkdir(parents=True)
            (remotes_dir / remote_id / "remoteEntry.js").write_text("export const init = () => {}\n")
        # The bundle mount needs its folder; the test needs nothing in it.
        (tmp_path / "spa-assets").mkdir()
        monkeypatch.setattr(spa_serving, "SPA_DIR", tmp_path)
        client = TestClient(create_sentinel_app(frozenset({"sdr", "sea"})))

        assert client.get("/remotes/air/remoteEntry.js").status_code == 404
        assert client.get("/remotes/sea/remoteEntry.js").status_code == 404
        assert client.get("/remotes/sdr/remoteEntry.js").status_code == 200
        assert client.get("/remotes/sdr-manager-local/remoteEntry.js").status_code == 200
