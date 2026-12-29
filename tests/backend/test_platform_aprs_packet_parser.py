"""The shared APRS packet parser with the real aprslib (``backend.platform.aprs_packet.parser``).

``test_decoder_aprs_entrypoint`` covers every branch with a fake aprslib. These
check that the package works as the backend imports it, on real packets.
"""

import pytest

from backend.platform.aprs_packet.parser import parse_aprs_packet


def test_reads_a_position_report():
    event = parse_aprs_packet("M0ABC-9>APRS,MB7UAA*:!5130.00N/00006.00W>on the road")

    assert event is not None
    assert event["from"] == "M0ABC-9"
    assert event["latitude"] == pytest.approx(51.5)
    assert event["longitude"] == pytest.approx(-0.1)


def test_reads_an_item_report_which_aprslib_itself_rejects():
    event = parse_aprs_packet("G4OBJ>APRS:)NET!5130.00N/00006.00WE")

    assert event is not None
    assert event["object_name"] == "NET"
    assert event["latitude"] == pytest.approx(51.5)
    assert event["longitude"] == pytest.approx(-0.1)


@pytest.mark.parametrize(
    "packet", ["", "garbage", "G4TLM>APRS", "G4TLM>APRS:!not a position"]
)
def test_an_unreadable_packet_gives_nothing(packet):
    assert parse_aprs_packet(packet) is None
