"""Tests for sentinel_sdr_manager_remote.services.foreign_claims — keeping off a dongle another app holds.

Several apps can share one SDR host. Each asks the host who holds the dongles
it has as radios and passes the others' claims to its own radio hub:
  * only another app's claim is passed on, for the address the hub streams from;
  * it is passed on for a few checks, never past the lease itself, so a
    release or a silent host frees the dongle without a message;
  * the poller asks at most once per `claims_refresh_s`.

What the hub does with a claim is covered by
services/radio/backend/tests/test_radio_claim_events.py.

Run with:  uv run --project backend pytest services/sdr-manager-remote/backend/tests/test_sdr_manager_remote_foreign_claims.py
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from sentinel_sdr_manager_remote.config import get_settings
from sentinel_sdr_manager_remote.services import foreign_claims
from sentinel_sdr_manager_remote.services import host_poller as poller_module
from sentinel_sdr_manager_remote.services.sdr_manager_client import (
    SdrManagerApiError,
    SdrManagerClient,
    SdrManagerUnreachableError,
)

HOST_ID = 1
THIS_APP = "sentinel:this-app"
OTHER_APP = "sentinel:other-app"
NOW_S = 1_800_000_000.0
NOW_MS = int(NOW_S * 1000)
FAR_EXPIRY_MS = NOW_MS + 120_000


def radio(**overrides: Any) -> dict[str, Any]:
    """A radio that mirrors one of the host's dongles."""
    return {
        "sdr_manager_host_id": HOST_ID,
        "sdr_manager_device_id": "serial:1",
        "host": "192.168.5.67",
        "port": 1234,
        **overrides,
    }


def held_by(holder: str, **overrides: Any) -> dict[str, Any]:
    """The host's answer for a reserved device."""
    return {"reserved": True, "reservation": {"holder": holder, "expires_at": FAR_EXPIRY_MS, **overrides}}


FREE = {"reserved": False, "reservation": None}


@pytest.fixture
def app(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """This app with its radios, the host's answers and the hub faked, at a fixed time."""
    state = SimpleNamespace(radios=[radio()], answers={}, asked=[], passed_on=[])

    class Client:
        async def get_reservation(self, device_id: str) -> SimpleNamespace:
            state.asked.append(device_id)
            answer = state.answers.get(device_id, FREE)
            if isinstance(answer, Exception):
                raise answer
            return SimpleNamespace(data=answer)

    async def read_setting(db: Any, namespace: str, key: str, default: Any = None) -> Any:
        assert (namespace, key) == ("sdr", "radios")
        return state.radios

    async def instance_id(db: Any) -> str:
        return THIS_APP

    async def tell_hub(host: str, port: int, expires_at_ms: int) -> None:
        state.passed_on.append((host, port, expires_at_ms))

    monkeypatch.setattr(foreign_claims, "read_setting", read_setting)
    monkeypatch.setattr(foreign_claims, "get_instance_id", instance_id)
    monkeypatch.setattr(foreign_claims, "tell_hub_claim_granted", tell_hub)
    monkeypatch.setattr(foreign_claims.time, "time", lambda: NOW_S)

    async def check() -> None:
        await foreign_claims.pass_on_foreign_claims(None, HOST_ID, Client())

    state.check = check
    return state


def lapse_after_checks_ms() -> int:
    return NOW_MS + int(foreign_claims.CHECKS_A_CLAIM_OUTLIVES * get_settings().claims_refresh_s * 1000)


class TestWhichClaimsArePassedOn:
    async def test_another_apps_claim_reaches_the_hub_at_the_radios_address(self, app: SimpleNamespace) -> None:
        app.answers = {"serial:1": held_by(OTHER_APP)}
        await app.check()
        assert app.passed_on == [("192.168.5.67", 1234, lapse_after_checks_ms())]

    async def test_this_apps_own_claim_is_not_passed_on(self, app: SimpleNamespace) -> None:
        """Its own claim already reached the hub, with its full lease; this one would cut that short."""
        app.answers = {"serial:1": held_by(THIS_APP)}
        await app.check()
        assert app.asked == ["serial:1"]
        assert app.passed_on == []

    @pytest.mark.parametrize("answer", [FREE, None, [], {}, {"reservation": "someone"}])
    async def test_a_free_dongle_or_an_unusable_answer_claims_nothing(self, app: SimpleNamespace, answer: Any) -> None:
        app.answers = {"serial:1": answer}
        await app.check()
        assert app.asked == ["serial:1"]
        assert app.passed_on == []

    @pytest.mark.parametrize(
        "failure", [SdrManagerUnreachableError("down"), SdrManagerApiError(404, "not_found", "No such device.")]
    )
    async def test_a_failed_check_does_not_stop_the_next_dongles(
        self, app: SimpleNamespace, failure: Exception
    ) -> None:
        app.radios = [radio(), radio(sdr_manager_device_id="serial:2", port=1236)]
        app.answers = {"serial:1": failure, "serial:2": held_by(OTHER_APP)}
        await app.check()
        assert app.asked == ["serial:1", "serial:2"]
        assert app.passed_on == [("192.168.5.67", 1236, lapse_after_checks_ms())]


class TestWhichRadiosAreAskedAbout:
    @pytest.mark.parametrize(
        "unrelated",
        [
            radio(sdr_manager_host_id=HOST_ID + 1),
            radio(sdr_manager_host_id=None),
            radio(sdr_manager_device_id=None),
            radio(host=None),
            radio(port=None),
            radio(port="1234"),
            "not a radio",
        ],
    )
    async def test_a_radio_that_is_not_one_of_the_hosts_dongles_is_skipped(
        self, app: SimpleNamespace, unrelated: Any
    ) -> None:
        app.radios = [unrelated, radio(sdr_manager_device_id="serial:2")]
        await app.check()
        assert app.asked == ["serial:2"]

    @pytest.mark.parametrize("radios", [None, [], {"serial:1": radio()}])
    async def test_no_usable_radio_list_asks_nothing(self, app: SimpleNamespace, radios: Any) -> None:
        app.radios = radios
        await app.check()
        assert app.asked == []


class TestHowLongAPassedOnClaimLasts:
    async def test_it_never_outlives_the_lease(self, app: SimpleNamespace) -> None:
        app.answers = {"serial:1": held_by(OTHER_APP, expires_at=NOW_MS + 1_000)}
        await app.check()
        assert app.passed_on[0][2] == NOW_MS + 1_000

    async def test_a_lease_without_a_usable_expiry_still_lapses(self, app: SimpleNamespace) -> None:
        app.answers = {"serial:1": held_by(OTHER_APP, expires_at=None)}
        await app.check()
        assert app.passed_on[0][2] == lapse_after_checks_ms()

    def test_it_outlives_one_missed_check(self) -> None:
        """Otherwise one slow answer would free a dongle that is still claimed."""
        assert foreign_claims.CHECKS_A_CLAIM_OUTLIVES >= 2


class TestHowOftenTheHostIsAsked:
    async def test_at_most_once_per_refresh_window(self, monkeypatch: pytest.MonkeyPatch) -> None:
        checked_hosts: list[int] = []

        async def record_check(db: Any, host_id: int, client: Any) -> None:
            checked_hosts.append(host_id)

        monkeypatch.setattr(poller_module, "pass_on_foreign_claims", record_check)
        snapshot = poller_module.HostSnapshot(host_id=HOST_ID)
        window_ms = int(get_settings().claims_refresh_s * 1000)
        poller = poller_module.HostPoller()

        await poller._refresh_foreign_claims(snapshot, None, NOW_MS)
        assert checked_hosts == [HOST_ID]
        await poller._refresh_foreign_claims(snapshot, None, NOW_MS + window_ms - 1)
        assert checked_hosts == [HOST_ID]
        await poller._refresh_foreign_claims(snapshot, None, NOW_MS + window_ms)
        assert checked_hosts == [HOST_ID, HOST_ID]


async def test_the_client_reads_one_devices_reservation(monkeypatch: pytest.MonkeyPatch) -> None:
    """A device id holds colons and may hold a slash, so it must stay one path segment."""
    requests: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=held_by(OTHER_APP))

    class MockedAsyncClient(httpx.AsyncClient):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, **{**kwargs, "transport": httpx.MockTransport(answer)})

    monkeypatch.setattr(httpx, "AsyncClient", MockedAsyncClient)
    response = await SdrManagerClient("10.0.0.5", 8000, "", service_token="test-token").get_reservation("usb:1/2")

    assert response.data == held_by(OTHER_APP)
    assert [request.method for request in requests] == ["GET"]
    assert requests[0].url.raw_path == b"/api/devices/usb%3A1%2F2/reservation"
