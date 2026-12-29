"""Characterization tests for the settings router.

Pins the JSON shapes and status codes of every endpoint so the Phase 2B
refactor (db_helpers, error_handlers) cannot silently change the API contract.
"""

from __future__ import annotations

import io
import json
from unittest.mock import AsyncMock

import pytest

from backend.platform.bus import bus

# ── GET /api/settings ─────────────────────────────────────────────────────────


class TestGetAllSettings:
    def test_empty_database_returns_empty_object(self, client):
        resp = client.get("/api/settings")
        assert resp.status_code == 200
        assert resp.json() == {}

    def test_after_put_returns_grouped_namespace(self, client):
        client.put("/api/settings/air/foo", json={"value": "bar"})
        client.put("/api/settings/air/baz", json={"value": 42})
        client.put("/api/settings/space/qux", json={"value": True})

        resp = client.get("/api/settings")
        assert resp.status_code == 200
        assert resp.json() == {
            "air": {"foo": "bar", "baz": 42},
            "space": {"qux": True},
        }


# ── GET /api/settings/{namespace} ─────────────────────────────────────────────


class TestGetNamespace:
    def test_unknown_namespace_returns_empty_object(self, client):
        resp = client.get("/api/settings/does_not_exist")
        assert resp.status_code == 200
        assert resp.json() == {}

    def test_returns_key_value_map(self, client):
        client.put("/api/settings/air/onlineUrl", json={"value": "https://example.com"})
        client.put("/api/settings/air/offgridUrl", json={"value": ""})

        resp = client.get("/api/settings/air")
        assert resp.status_code == 200
        assert resp.json() == {
            "onlineUrl": "https://example.com",
            "offgridUrl": "",
        }

    def test_does_not_leak_other_namespaces(self, client):
        client.put("/api/settings/air/a", json={"value": 1})
        client.put("/api/settings/space/b", json={"value": 2})

        air = client.get("/api/settings/air").json()
        assert "a" in air and "b" not in air


# ── PUT /api/settings/{namespace}/{key} ───────────────────────────────────────


class TestUpsertSetting:
    def test_insert_returns_ok(self, client):
        resp = client.put("/api/settings/air/key1", json={"value": "first"})
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}

    def test_update_overwrites_previous_value(self, client):
        client.put("/api/settings/air/key1", json={"value": "first"})
        client.put("/api/settings/air/key1", json={"value": "second"})
        resp = client.get("/api/settings/air")
        assert resp.json() == {"key1": "second"}

    def test_value_can_be_object(self, client):
        payload = {"nested": {"a": 1, "b": [2, 3]}}
        client.put("/api/settings/space/blob", json={"value": payload})
        assert client.get("/api/settings/space").json() == {"blob": payload}

    def test_value_can_be_list(self, client):
        client.put("/api/settings/air/list", json={"value": [1, 2, 3]})
        assert client.get("/api/settings/air").json() == {"list": [1, 2, 3]}

    def test_value_can_be_boolean(self, client):
        client.put("/api/settings/air/flag", json={"value": True})
        assert client.get("/api/settings/air").json() == {"flag": True}


# ── DELETE /api/settings/{namespace}/{key} ────────────────────────────────────


class TestDeleteSetting:
    def test_deletes_a_stored_setting(self, client):
        client.put("/api/settings/sea/aisFeedTimeoutSec", json={"value": 30})

        assert client.delete("/api/settings/sea/aisFeedTimeoutSec").status_code == 200
        assert "aisFeedTimeoutSec" not in client.get("/api/settings/sea").json()


# ── app.location validation (PUT + config upload) ─────────────────────────────


class TestAppLocationValidation:
    def test_valid_pair_is_stored(self, client):
        resp = client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": 54.97, "longitude": -1.6}},
        )
        assert resp.status_code == 200
        assert client.get("/api/settings/app").json() == {
            "location": {"latitude": 54.97, "longitude": -1.6}
        }

    def test_empty_pair_stored_as_unset(self, client):
        resp = client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": "", "longitude": ""}},
        )
        assert resp.status_code == 200
        assert client.get("/api/settings/app").json() == {
            "location": {"latitude": "", "longitude": ""}
        }

    def test_out_of_range_latitude_returns_400(self, client):
        resp = client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": 200, "longitude": 0}},
        )
        assert resp.status_code == 400

    def test_partial_pair_returns_400(self, client):
        resp = client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": 54.97, "longitude": ""}},
        )
        assert resp.status_code == 400

    def test_non_numeric_returns_400(self, client):
        resp = client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": "abc", "longitude": "def"}},
        )
        assert resp.status_code == 400

    def test_location_round_trips_through_preview(self, client):
        client.put(
            "/api/settings/app/location",
            json={"value": {"latitude": 54.97, "longitude": -1.6}},
        )
        body = json.loads(client.get("/api/settings/config/preview").content)
        assert body["app"]["location"] == {"latitude": 54.97, "longitude": -1.6}

    def test_upload_with_invalid_location_returns_400(self, client):
        resp = client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(
                        json.dumps(
                            {"app": {"location": {"latitude": 999, "longitude": 0}}}
                        ).encode()
                    ),
                    "application/json",
                )
            },
        )
        assert resp.status_code == 400

    def test_upload_with_valid_location_persists(self, client):
        client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(
                        json.dumps(
                            {"app": {"location": {"latitude": 1.5, "longitude": 2.5}}}
                        ).encode()
                    ),
                    "application/json",
                )
            },
        )
        assert client.get("/api/settings/app").json() == {
            "location": {"latitude": 1.5, "longitude": 2.5}
        }


class TestAircraftIconStyleValidation:
    """`air/aircraftIconStyle` is an allow-list: only the two styles are stored."""

    @pytest.mark.parametrize("style", ["arrow", "silhouette"])
    def test_stores_each_style(self, client, style):
        resp = client.put("/api/settings/air/aircraftIconStyle", json={"value": style})
        assert resp.status_code == 200
        assert client.get("/api/settings/air").json()["aircraftIconStyle"] == style

    @pytest.mark.parametrize(
        "value",
        [
            "sideways",
            "SILHOUETTE",
            "",
            None,
            7,
            ["arrow"],
            {"style": "arrow"},
            "<img src=x>",
        ],
    )
    def test_rejects_anything_else_and_keeps_the_stored_style(self, client, value):
        client.put("/api/settings/air/aircraftIconStyle", json={"value": "silhouette"})
        resp = client.put("/api/settings/air/aircraftIconStyle", json={"value": value})
        assert resp.status_code == 400
        assert (
            resp.json()["detail"] == "aircraftIconStyle must be 'arrow' or 'silhouette'"
        )
        assert (
            client.get("/api/settings/air").json()["aircraftIconStyle"] == "silhouette"
        )

    def test_does_not_constrain_other_air_keys(self, client):
        resp = client.put("/api/settings/air/someOtherKey", json={"value": "sideways"})
        assert resp.status_code == 200

    def test_upload_with_an_invalid_style_returns_400_and_writes_nothing(self, client):
        resp = client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(
                        json.dumps(
                            {
                                "app": {"notificationSound": True},
                                "air": {"aircraftIconStyle": "sideways"},
                            }
                        ).encode()
                    ),
                    "application/json",
                )
            },
        )
        assert resp.status_code == 400
        assert "aircraftIconStyle" not in client.get("/api/settings/air").json()


# ── GET /api/settings/config/preview ──────────────────────────────────────────


class TestConfigPreview:
    def test_returns_json_content_type(self, client):
        resp = client.get("/api/settings/config/preview")
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("application/json")

    def test_empty_database_is_empty_object(self, client):
        resp = client.get("/api/settings/config/preview")
        assert json.loads(resp.content) == {}

    def test_includes_all_namespaces(self, client):
        client.put("/api/settings/air/a", json={"value": 1})
        client.put("/api/settings/space/b", json={"value": 2})
        body = json.loads(client.get("/api/settings/config/preview").content)
        assert body == {"air": {"a": 1}, "space": {"b": 2}}

    def test_hides_internal_instance_id(self, client):
        # app.instanceId is this Sentinel's identity for SDR Manager reservations,
        # not a setting: it must never be exported (a copied config would make
        # two installs look like the same client).
        client.put("/api/settings/app/instanceId", json={"value": "sentinel:abc"})
        client.put("/api/settings/app/notificationSound", json={"value": True})
        body = json.loads(client.get("/api/settings/config/preview").content)
        assert body == {"app": {"notificationSound": True}}


# ── POST /api/settings/config/upload ──────────────────────────────────────────


class TestConfigUpload:
    def _upload(self, client, payload):
        return client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(json.dumps(payload).encode()),
                    "application/json",
                )
            },
        )

    def test_returns_status_ok(self, client):
        resp = self._upload(client, {"air": {"key": "value"}})
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}

    def test_settings_are_persisted_after_upload(self, client):
        self._upload(client, {"air": {"a": 1, "b": 2}, "space": {"c": 3}})
        assert client.get("/api/settings").json() == {
            "air": {"a": 1, "b": 2},
            "space": {"c": 3},
        }

    def test_invalid_json_returns_400(self, client):
        resp = client.post(
            "/api/settings/config/upload",
            files={
                "file": ("config.json", io.BytesIO(b"not json"), "application/json")
            },
        )
        assert resp.status_code == 400

    def test_non_object_root_returns_400(self, client):
        resp = self._upload(client, ["array", "instead", "of", "object"])
        assert resp.status_code == 400

    def test_sdr_radios_get_sequential_ids(self, client):
        payload = {
            "sdr": {
                "radios": [
                    {"name": "a", "host": "h", "port": 1, "enabled": True},
                    {"name": "b", "host": "h", "port": 1, "enabled": True, "id": 5},
                    {"name": "c", "host": "h", "port": 1, "enabled": True},
                ],
            },
        }
        self._upload(client, payload)
        radios = client.get("/api/settings/sdr").json()["radios"]
        ids = [r["id"] for r in radios]
        # `b` already had id=5; `a` and `c` must have integer ids and not collide with each other.
        assert all(isinstance(i, int) for i in ids)
        assert len(set(ids)) == 3

    def test_ignores_internal_instance_id_on_upload(self, client):
        client.put("/api/settings/app/instanceId", json={"value": "sentinel:mine"})
        self._upload(
            client,
            {"app": {"instanceId": "sentinel:theirs", "notificationSound": True}},
        )
        app_settings = client.get("/api/settings/app").json()
        assert app_settings["instanceId"] == "sentinel:mine"
        assert app_settings["notificationSound"] is True

    # ── APRS decoder follows sdr.aprs_radio_id ────────────────────────────────

    def test_reconciles_aprs_decoder_when_radio_changes(self, client, monkeypatch):
        from sentinel_radio.routers import decode as decode_router

        reconcile = AsyncMock()
        monkeypatch.setattr(decode_router, "reconcile_aprs_decode", reconcile)
        client.put("/api/settings/sdr/aprs_radio_id", json={"value": 1})

        self._upload(client, {"sdr": {"aprs_radio_id": 2}})

        reconcile.assert_awaited_once()
        _db, previous_radio_id, next_radio_id = reconcile.await_args.args
        assert (previous_radio_id, next_radio_id) == (1, 2)

    def test_reconciles_aprs_decoder_when_radio_cleared(self, client, monkeypatch):
        from sentinel_radio.routers import decode as decode_router

        reconcile = AsyncMock()
        monkeypatch.setattr(decode_router, "reconcile_aprs_decode", reconcile)
        client.put("/api/settings/sdr/aprs_radio_id", json={"value": 1})

        self._upload(client, {"sdr": {"aprs_radio_id": None}})

        _db, previous_radio_id, next_radio_id = reconcile.await_args.args
        assert (previous_radio_id, next_radio_id) == (1, None)

    def test_leaves_aprs_decoder_alone_when_radio_unchanged(self, client, monkeypatch):
        from sentinel_radio.routers import decode as decode_router

        reconcile = AsyncMock()
        monkeypatch.setattr(decode_router, "reconcile_aprs_decode", reconcile)
        client.put("/api/settings/sdr/aprs_radio_id", json={"value": 1})

        self._upload(client, {"sdr": {"aprs_radio_id": 1, "displayBandPlan": False}})
        self._upload(client, {"app": {"notificationSound": True}})

        reconcile.assert_not_awaited()

    # ── APRS channel follows comms.aprsChannelHz ───────────────────────────────

    def test_applies_an_uploaded_aprs_channel_when_radio_unchanged(
        self, client, monkeypatch
    ):
        from sentinel_radio.routers import decode as decode_router

        apply_channel = AsyncMock()
        monkeypatch.setattr(decode_router, "apply_aprs_channel", apply_channel)
        client.put("/api/settings/sdr/aprs_radio_id", json={"value": 1})

        self._upload(client, {"comms": {"aprsChannelHz": 144390000}})

        apply_channel.assert_awaited_once_with(144390000)

    def test_uploaded_invalid_aprs_channel_falls_back_to_default(
        self, client, monkeypatch
    ):
        from backend.config import settings as app_settings
        from sentinel_radio.routers import decode as decode_router

        apply_channel = AsyncMock()
        monkeypatch.setattr(decode_router, "apply_aprs_channel", apply_channel)

        self._upload(client, {"comms": {"aprsChannelHz": "junk"}})

        apply_channel.assert_awaited_once_with(app_settings.aprs_channel_hz)

    def test_upload_without_aprs_channel_does_not_touch_the_bridge(
        self, client, monkeypatch
    ):
        from sentinel_radio.routers import decode as decode_router

        apply_channel = AsyncMock()
        monkeypatch.setattr(decode_router, "apply_aprs_channel", apply_channel)

        self._upload(client, {"comms": {"aprsRetentionMinutes": 10}})

        apply_channel.assert_not_awaited()

    # ── sdr.groups authority on import ────────────────────────────────────────
    # SDR groups/frequencies are no longer part of config-upload (they live in a
    # dedicated store, excluded via _EXCLUDED_DATA_KEYS). POST /api/sdr/data/
    # frequencies owns the reconcile, so these authority tests target it.
    def _set_sdr_data(self, client, sdr_block):
        return client.post("/api/sdr/data/frequencies", json=sdr_block)

    # ── per-frequency tuning settings on reconcile ────────────────────────────


# ── PUT /api/settings/comms/aprsChannelHz ──────────────────────────────────────


class TestAprsChannelSetting:
    def test_valid_channel_is_stored_and_applied(self, client, monkeypatch):
        from sentinel_radio.routers import decode as decode_router

        apply_channel = AsyncMock()
        monkeypatch.setattr(decode_router, "apply_aprs_channel", apply_channel)

        resp = client.put(
            "/api/settings/comms/aprsChannelHz", json={"value": 144390000}
        )

        assert resp.status_code == 200
        assert client.get("/api/settings/comms").json()["aprsChannelHz"] == 144390000
        apply_channel.assert_awaited_once_with(144390000)

    def test_numeric_string_is_normalised_to_int_hz(self, client, monkeypatch):
        from sentinel_radio.routers import decode as decode_router

        monkeypatch.setattr(decode_router, "apply_aprs_channel", AsyncMock())
        client.put("/api/settings/comms/aprsChannelHz", json={"value": "144800000"})
        assert client.get("/api/settings/comms").json()["aprsChannelHz"] == 144800000

    @pytest.mark.parametrize("value", ["junk", None, 1000, 2_000_000_000, True])
    def test_invalid_channel_is_rejected_and_not_stored(
        self, client, monkeypatch, value
    ):
        from sentinel_radio.routers import decode as decode_router

        apply_channel = AsyncMock()
        monkeypatch.setattr(decode_router, "apply_aprs_channel", apply_channel)

        resp = client.put("/api/settings/comms/aprsChannelHz", json={"value": value})

        assert resp.status_code == 400
        assert "aprsChannelHz" in resp.json()["detail"]
        assert "aprsChannelHz" not in client.get("/api/settings/comms").json()
        apply_channel.assert_not_awaited()


class TestConfigFileStatus:
    def test_reports_the_live_file_path_and_edit_stamp(
        self, client, monkeypatch, tmp_path
    ):
        from backend.config import settings as app_settings
        from backend.services import app_config_file

        monkeypatch.setattr(
            app_settings, "app_config_path", str(tmp_path / "live.json")
        )
        monkeypatch.setattr(app_config_file.sync, "external_edit_at", 1234)
        resp = client.get("/api/settings/config/file-status")
        assert resp.status_code == 200
        # Tests skip the lifespan, so the background sync is not running here.
        assert resp.json() == {
            "path": str(tmp_path / "live.json"),
            "syncing": False,
            "external_edit_at": 1234,
        }


class TestAprsKissServerValidation:
    """Comms dials this address, so a bad one is refused at the edge (400) and
    never stored."""

    @pytest.mark.parametrize("value", ["no-port.example", "tnc:8001\nx", 8001])
    def test_a_bad_value_is_refused_and_not_stored(self, client, value):
        resp = client.put("/api/settings/comms/aprsKissServer", json={"value": value})
        assert resp.status_code == 400
        assert "aprsKissServer" in resp.json()["detail"]
        assert "aprsKissServer" not in client.get("/api/settings/comms").json()

    def test_a_good_value_is_stored_in_its_canonical_form(self, client):
        resp = client.put(
            "/api/settings/comms/aprsKissServer", json={"value": " tnc.local:8001 "}
        )
        assert resp.status_code == 200
        comms = client.get("/api/settings/comms").json()
        assert comms["aprsKissServer"] == "tnc.local:8001"

    def test_the_same_key_in_another_namespace_is_not_checked(self, client):
        resp = client.put("/api/settings/air/aprsKissServer", json={"value": "no-port"})
        assert resp.status_code == 200

    def test_an_uploaded_config_with_a_bad_value_is_refused(self, client):
        payload = json.dumps({"comms": {"aprsKissServer": "no-port"}}).encode()
        resp = client.post(
            "/api/settings/config/upload",
            files={"file": ("config.json", io.BytesIO(payload), "application/json")},
        )
        assert resp.status_code == 400
        assert "aprsKissServer" in resp.json()["detail"]


class TestMeshBrokersValidation:
    """Comms dials these brokers, and any page can read the setting: a bad address
    or a password is refused at the edge (400) and never stored."""

    @pytest.mark.parametrize(
        "broker",
        [
            {"id": "lan", "host": "mqtt://broker.example"},
            {"id": "lan", "host": "broker.example", "password": "hunter2"},
        ],
    )
    def test_a_bad_list_is_refused_and_not_stored(self, client, broker):
        resp = client.put("/api/settings/comms/meshBrokers", json={"value": [broker]})
        assert resp.status_code == 400
        assert "meshBrokers" in resp.json()["detail"]
        assert "hunter2" not in resp.text
        assert "meshBrokers" not in client.get("/api/settings/comms").json()

    def test_a_good_list_is_stored_with_every_field(self, client):
        resp = client.put(
            "/api/settings/comms/meshBrokers",
            json={"value": [{"id": "lan", "host": " broker.example "}]},
        )
        assert resp.status_code == 200
        [stored] = client.get("/api/settings/comms").json()["meshBrokers"]
        assert (stored["host"], stored["port"], stored["enabled"]) == (
            "broker.example",
            1883,
            True,
        )

    def test_the_same_key_in_another_namespace_is_not_checked(self, client):
        resp = client.put("/api/settings/air/meshBrokers", json={"value": "anything"})
        assert resp.status_code == 200

    def test_an_uploaded_config_with_a_password_is_refused(self, client):
        document = {
            "comms": {"meshBrokers": [{"id": "x", "host": "y", "password": "hunter2"}]}
        }
        resp = client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(json.dumps(document).encode()),
                    "application/json",
                )
            },
        )
        assert resp.status_code == 400
        assert "not kept in the settings" in resp.json()["detail"]
        assert "meshBrokers" not in client.get("/api/settings/comms").json()

    def test_an_uploaded_config_with_good_brokers_is_stored_complete(self, client):
        document = {"comms": {"meshBrokers": [{"id": "x", "host": "broker.example"}]}}
        resp = client.post(
            "/api/settings/config/upload",
            files={
                "file": (
                    "config.json",
                    io.BytesIO(json.dumps(document).encode()),
                    "application/json",
                )
            },
        )
        assert resp.status_code == 200
        [stored] = client.get("/api/settings/comms").json()["meshBrokers"]
        assert stored["topic"] == "meshcore/+/+/packets"


class TestMeshChoicesValidation:
    """The mesh scopes and radio settings can be edited by hand, so a bad one is
    refused (400) and never stored; a good one is announced, so Comms carries it out."""

    BAD_RADIO = {"publicKey": "ab" * 32, "latitude": 91, "longitude": 0}

    def upload(self, client, document):
        body = io.BytesIO(json.dumps(document).encode())
        return client.post(
            "/api/settings/config/upload",
            files={"file": ("config.json", body, "application/json")},
        )

    def test_a_bad_value_is_refused_and_not_stored(self, client):
        resp = client.put(
            "/api/settings/comms/meshRadios", json={"value": [self.BAD_RADIO]}
        )
        assert resp.status_code == 400
        assert "meshRadios 0.latitude" in resp.json()["detail"]
        assert "meshRadios" not in client.get("/api/settings/comms").json()

    def test_a_good_value_is_stored_tidied(self, client):
        resp = client.put("/api/settings/comms/meshScopes", json={"value": ["#Wales"]})
        assert resp.status_code == 200
        assert client.get("/api/settings/comms").json()["meshScopes"] == ["wales"]

    def test_the_same_key_in_another_namespace_is_not_checked(self, client):
        resp = client.put("/api/settings/air/meshScopes", json={"value": "anything"})
        assert resp.status_code == 200

    def test_an_uploaded_config_with_a_bad_value_changes_nothing(self, client):
        document = {"comms": {"meshScopes": ["wales"], "meshRadios": [self.BAD_RADIO]}}
        resp = self.upload(client, document)
        assert resp.status_code == 400
        assert "meshRadios 0.latitude" in resp.json()["detail"]
        assert "meshScopes" not in client.get("/api/settings/comms").json()

    def test_an_uploaded_config_is_stored_tidied_and_announced(self, client):
        announced: list[str] = []

        async def note(payload):
            announced.extend(payload["keys"])

        unsubscribe = bus.subscribe("settings.changed.comms", note)
        try:
            resp = self.upload(client, {"comms": {"meshScopes": ["#Wales"]}})
        finally:
            unsubscribe()
        assert resp.status_code == 200
        assert client.get("/api/settings/comms").json()["meshScopes"] == ["wales"]
        assert "meshScopes" in announced


class TestConfigUploadValidation:
    def test_an_invalid_upload_is_a_400(self, client):
        resp = client.post(
            "/api/settings/config/upload",
            files={"file": ("c.json", io.BytesIO(b"[1]"), "application/json")},
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Config must be a JSON object"
