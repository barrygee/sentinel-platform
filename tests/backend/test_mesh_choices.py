"""Tests for the scopes and radio settings of Comms's live mesh map (backend/platform/mesh_choices.py).

They can be edited by hand in the config file, so a mistake must be refused with where it is,
and what is accepted must be what the mesh code can use.
"""

from __future__ import annotations

import pytest

from backend.platform.mesh_choices import InvalidMeshChoices, validated_mesh_choice

KEY = "ab" * 32
RADIO = {
    "publicKey": KEY,
    "name": "Base",
    "latitude": 54.9,
    "longitude": -1.6,
    "defaultScope": "wales",
}


class TestAccepted:
    @pytest.mark.parametrize("key", ["meshScopes", "meshChannelScopes", "meshRadios"])
    def test_null_is_not_written_yet_and_a_list_can_be_empty(self, key):
        assert validated_mesh_choice(key, None) is None
        assert validated_mesh_choice(key, []) == []

    def test_scopes_are_tidied_sorted_and_there_once(self):
        assert validated_mesh_choice(
            "meshScopes", [" #Wales ", "kent", "wales", "é" * 15]
        ) == [
            "kent",
            "wales",
            "é" * 15,
        ]

    def test_a_channel_is_named_or_has_an_id(self):
        channels = [
            {"channel": "#test", "scope": "#Wales"},
            {"channel": "", "scope": "kent", "id": KEY},
        ]
        assert validated_mesh_choice("meshChannelScopes", channels) == [
            {"channel": "#test", "scope": "wales"},
            {"channel": "", "scope": "kent", "id": KEY},
        ]

    def test_a_radio_is_filled_in(self):
        assert validated_mesh_choice("meshRadios", [RADIO]) == [RADIO]
        assert validated_mesh_choice("meshRadios", [{"publicKey": KEY}]) == [
            {
                "publicKey": KEY,
                "name": "",
                "latitude": None,
                "longitude": None,
                "defaultScope": None,
            }
        ]

    def test_a_radio_can_have_no_default_scope_and_sit_at_the_edge_of_the_map(self):
        edge = {**RADIO, "latitude": -90, "longitude": 180, "defaultScope": ""}
        assert validated_mesh_choice("meshRadios", [edge]) == [edge]


class TestRefused:
    @pytest.mark.parametrize(
        ("key", "value", "where"),
        [
            ("meshScopes", "wales", "^meshScopes: Input should be"),
            (
                "meshScopes",
                ["wales", "north east"],
                "^meshScopes 1: a scope is letters",
            ),
            ("meshScopes", ["é" * 15 + "a"], "meshScopes 0: a scope is"),
            ("meshScopes", [7], "meshScopes 0"),
            (
                "meshScopes",
                [f"scope{index}" for index in range(101)],
                "^meshScopes: List should have at most 100",
            ),
            ("meshChannelScopes", [{"channel": "#test"}], "0.scope: Field required"),
            (
                "meshChannelScopes",
                [{"channel": "#test", "scope": ""}],
                "0.scope: a scope is",
            ),
            (
                "meshChannelScopes",
                [{"channel": "", "scope": "wales"}],
                "a channel needs a name",
            ),
            (
                "meshChannelScopes",
                [{"channel": "#test", "scope": "wales", "id": "AB"}],
                "0.id",
            ),
            (
                "meshChannelScopes",
                [{"channel": "#test", "scope": "wales", "key": "x"}],
                "0.key",
            ),
            (
                "meshChannelScopes",
                [{"channel": "#test", "scope": name} for name in "ab"],
                "a channel is there twice",
            ),
            ("meshRadios", [{"name": "Base"}], "0.publicKey: Field required"),
            ("meshRadios", [{**RADIO, "publicKey": "AB" * 32}], "0.publicKey"),
            ("meshRadios", [{**RADIO, "latitude": 90.1}], "0.latitude"),
            ("meshRadios", [{**RADIO, "longitude": -180.1}], "0.longitude"),
            ("meshRadios", [{**RADIO, "latitude": float("nan")}], "0.latitude"),
            ("meshRadios", [{**RADIO, "latitude": "54.9"}], "0.latitude"),
            (
                "meshRadios",
                [{**RADIO, "longitude": None}],
                "both a latitude and a longitude",
            ),
            (
                "meshRadios",
                [{**RADIO, "defaultScope": "é" * 15}],
                "0.defaultScope: a radio's default scope",
            ),
            ("meshRadios", [{**RADIO, "pin": "123456"}], "0.pin"),
            ("meshRadios", [RADIO, RADIO], "^meshRadios: a radio is there twice"),
        ],
    )
    def test_with_the_setting_and_where_it_is_wrong(self, key, value, where):
        with pytest.raises(InvalidMeshChoices, match=where):
            validated_mesh_choice(key, value)
