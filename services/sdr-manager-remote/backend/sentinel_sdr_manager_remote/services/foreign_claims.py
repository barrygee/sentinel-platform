"""Dongles another app has claimed on a shared SDR host.

Several apps can use one SDR Manager. Its leases stop two of them claiming a
dongle for ADS-B, but the relay streams to anyone and gives its tuning to
whoever asks first, so an app that never claims (AIS, APRS or listening) could
still retune a dongle another app holds. Each app therefore reads who holds the
dongles it has as radios, and passes the others' claims to its own radio hub,
which then keeps off the tuning as it does for this app's claims.

A claim is passed on for only a few checks at a time, never for its whole
lease. A release, a forced takeover or a host that stops answering then needs
no message of its own: the hub's record lapses.
"""

from __future__ import annotations

import logging
import time
from typing import Any

from backend.core.instance_identity import get_instance_id
from backend.platform.settings_client import read_setting
from sqlalchemy.ext.asyncio import AsyncSession

from sentinel_sdr_manager_remote.config import get_settings
from sentinel_sdr_manager_remote.services.hub_claims import tell_hub_claim_granted
from sentinel_sdr_manager_remote.services.sdr_manager_client import (
    SdrManagerApiError,
    SdrManagerClient,
    SdrManagerUnreachableError,
)

logger = logging.getLogger(__name__)

CHECKS_A_CLAIM_OUTLIVES = 3
"""How many claim checks a passed-on claim lasts, so one slow or failed check doesn't free the dongle."""


async def pass_on_foreign_claims(db: AsyncSession, host_id: int, client: SdrManagerClient) -> None:
    """Tell the radio hub which of `host_id`'s dongles, used as radios here, another app holds.

    Never raises for a host that doesn't answer: the dongle is then treated as
    free, as every other reading of an unreachable host is.
    """
    radios = await read_setting(db, "sdr", "radios", default=[])
    for radio in radios if isinstance(radios, list) else []:
        if not _streams_from(radio, host_id):
            continue
        try:
            response = await client.get_reservation(radio["sdr_manager_device_id"])
        except (SdrManagerUnreachableError, SdrManagerApiError) as error:
            logger.debug("Could not read who holds %s: %s", radio["sdr_manager_device_id"], error)
            continue
        reservation = response.data.get("reservation") if isinstance(response.data, dict) else None
        if isinstance(reservation, dict) and reservation.get("holder") != await get_instance_id(db):
            await tell_hub_claim_granted(radio["host"], radio["port"], _lapse_time_ms(reservation))


def _streams_from(radio: Any, host_id: int) -> bool:
    """Whether `radio` mirrors one of the host's dongles and has the address the hub would connect to."""
    return (
        isinstance(radio, dict)
        and radio.get("sdr_manager_host_id") == host_id
        and isinstance(radio.get("sdr_manager_device_id"), str)
        and isinstance(radio.get("host"), str)
        and isinstance(radio.get("port"), int)
    )


def _lapse_time_ms(reservation: dict[str, Any]) -> int:
    """When the hub should let a passed-on claim lapse (Unix ms): soon, and never after the lease itself."""
    lapses_at_ms = int((time.time() + CHECKS_A_CLAIM_OUTLIVES * get_settings().claims_refresh_s) * 1000)
    lease_expires_at_ms = reservation.get("expires_at")
    return min(lapses_at_ms, lease_expires_at_ms) if isinstance(lease_expires_at_ms, int) else lapses_at_ms
