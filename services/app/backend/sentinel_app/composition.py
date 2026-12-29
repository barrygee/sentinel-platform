"""The main app's parts, each tagged with its component, and the factory that builds the app from them.

`tests/in_process_app.py` builds the test suite's all-in-one app with this
module and every component. Each part carries the id of the component it
belongs to (`sentinel_app.components`), or None for core's own parts, which
always run. Filtering keeps the order of what is left, so lifecycle order and
route-matching order never change.

Components are listed by name and imported only if installed: the sections
live in repos of their own, so nothing here may import one directly.
"""

from __future__ import annotations

import logging
from importlib import import_module
from pkgutil import resolve_name

from backend.core import (
    app_certificate,
    app_docs,
    app_mode,
    app_sections,
    notifications,
    registry_router,
)
from backend.core.app import CORE_LIFECYCLES, create_core_app
from backend.core.service_registry import registry
from backend.platform.lifecycle import ModuleLifecycle
from backend.platform.service_manifest import ServiceManifest
from backend.routers import offline_map
from backend.routers import settings as settings_router
from fastapi import APIRouter, FastAPI

from sentinel_app.components import ALL_COMPONENTS, COMPONENT_PACKAGES, installed_components, keep_selected

logger = logging.getLogger(__name__)

# The components with a lifecycle, in the order the app runs them after core's.
# The order is load-bearing — see backend/platform/lifecycle.py:
#   prepare: core (schema, migrations, settings seed) → sdr (frequency +
#            band-plan seed) → space (its tables, satellite radio backfill) → …
#   start:   loop-lag monitor → core (config file sync, offline
#            maps) → radio hub (resumed APRS/AIS decode) → sdr-manager-remote
#            (host poller) → comms → sea → air (squawk watcher; it asks the hub where the
#            receiver is)
#   stop:    the reverse.
# The docs service has no lifecycle.
LIFECYCLE_ORDER: tuple[str, ...] = ("sdr", "space", "radio", "sdr-manager-remote", "comms", "sea", "air")

# Every component, in the order their manifests are registered.
MANIFEST_ORDER: tuple[str, ...] = ("air", "space", "sea", "comms", "sdr", "radio", "docs", "sdr-manager-remote")

# Core's routers (tagged None) and where to find every component's
# (`module:attribute`, one router or a sequence of them), in route-matching order.
#
# The order is load-bearing: the parity route-inventory golden pins it. The
# radio hub and the SDR section share the /api/sdr/ prefix, so their routers
# are interleaved in the order the single SDR router once registered them.
ROUTER_ORDER: tuple[tuple[None, APIRouter] | tuple[str, str], ...] = (
    ("air", "sentinel_air.router:router"),
    # Core notifications keep their /api/air/messages paths (B5).
    (None, notifications.router),
    ("space", "sentinel_space.router:router"),
    ("comms", "sentinel_comms.router:router"),
    ("sea", "sentinel_sea.router:router"),
    (None, settings_router.router),
    ("radio", "sentinel_radio.routers.radios:router"),
    ("sdr", "sentinel_sdr.router:router"),
    ("radio", "sentinel_radio.routers.radio_control:router"),
    ("radio", "sentinel_radio.routers.decode:router"),
    ("radio", "sentinel_radio.routers.decoders:router"),
    ("radio", "sentinel_radio.routers.iq_captures:router"),
    # Air's, despite sitting under /api/sdr/ (the SDR Manager dongle behind ADS-B).
    ("air", "sentinel_air.adsb_source_router:router"),
    (None, offline_map.router),
    (None, app_sections.router),
    (None, app_docs.router),
    (None, app_mode.router),
    (None, app_certificate.router),
    (None, registry_router.router),
    # The getting-started guide's markdown.
    ("docs", "sentinel_docs.router:router"),
    # The remote SDR hosts (SDR Manager, other machines).
    ("sdr-manager-remote", "sentinel_sdr_manager_remote.routers:ROUTERS"),
)

# The components this installation can run, looked up once: installing a
# package needs a restart anyway.
INSTALLED_COMPONENTS: frozenset[str] = installed_components()


def load_lifecycles() -> tuple[tuple[str | None, ModuleLifecycle], ...]:
    """Core's lifecycles and every installed component's, tagged, in the order the app runs them."""
    return (
        *((None, core_lifecycle) for core_lifecycle in CORE_LIFECYCLES),
        *(
            (component_id, import_module(f"{COMPONENT_PACKAGES[component_id]}.module").lifecycle)
            for component_id in LIFECYCLE_ORDER
            if component_id in INSTALLED_COMPONENTS
        ),
    )


def load_manifests() -> tuple[tuple[str, ServiceManifest], ...]:
    """Every installed component's manifest, tagged, in the order they are registered."""
    return tuple(
        (component_id, import_module(f"{COMPONENT_PACKAGES[component_id]}.module").manifest)
        for component_id in MANIFEST_ORDER
        if component_id in INSTALLED_COMPONENTS
    )


# Loaded with this module, not per app, so every installed component's tables
# are known to the ORM before core creates the schema, even when it is switched off.
TAGGED_LIFECYCLES: tuple[tuple[str | None, ModuleLifecycle], ...] = load_lifecycles()
TAGGED_MANIFESTS: tuple[tuple[str, ServiceManifest], ...] = load_manifests()


def tagged_routers() -> list[tuple[str | None, APIRouter]]:
    """Core's routers and every installed component's, tagged, in route-matching order (`ROUTER_ORDER`)."""
    routers: list[tuple[str | None, APIRouter]] = []
    for component_id, router_source in ROUTER_ORDER:
        if isinstance(router_source, APIRouter):
            routers.append((component_id, router_source))
        elif component_id in INSTALLED_COMPONENTS:
            loaded = resolve_name(router_source)
            component_routers = [loaded] if isinstance(loaded, APIRouter) else loaded
            routers.extend((component_id, router) for router in component_routers)
    return routers


def lifecycles_for(components: frozenset[str]) -> tuple[ModuleLifecycle, ...]:
    """Core's lifecycles and the chosen components', in the order the app runs them."""
    return tuple(keep_selected(TAGGED_LIFECYCLES, components))


def manifests_for(components: frozenset[str]) -> tuple[ServiceManifest, ...]:
    """The chosen components' manifests, in the order they are registered."""
    return tuple(keep_selected(TAGGED_MANIFESTS, components))


def routers_for(components: frozenset[str]) -> list[APIRouter]:
    """Core's routers and the chosen components', in route-matching order."""
    return keep_selected(tagged_routers(), components)


def create_sentinel_app(components: frozenset[str]) -> FastAPI:
    """Build core plus the chosen components as one app, and register their services with the registry.

    Registered before returning, so the sections are listed before the first
    request (the tests skip the lifespan). `serve_section_remotes` is on
    because this one process serves every section's UI remote itself, except
    those of the components left out: a shell that loaded one would show a
    section whose API isn't there. A chosen component that isn't installed is
    left out too.
    """
    not_installed = components - INSTALLED_COMPONENTS
    if not_installed:
        logger.info("not installed, so left out: %s", ", ".join(sorted(not_installed)))
    app = create_core_app(
        routers=routers_for(components),
        lifecycles=lifecycles_for(components),
        serve_section_remotes=True,
        withheld_section_remotes=ALL_COMPONENTS - (components & INSTALLED_COMPONENTS),
    )
    registry.register_in_process(list(manifests_for(components)), instance_id="core")
    return app
