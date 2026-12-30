"""Telling the radio hub that a dongle is claimed, so it leaves the tuning alone.

Two claims reach the hub this way: this app's own (`reservations.py`) and, when
several apps share one SDR Manager, another app's (`foreign_claims.py`).
"""

from __future__ import annotations

import logging

from backend.platform.bus import bus

logger = logging.getLogger(__name__)

CLAIM_GRANTED_SUBJECT = "sdr-manager.claims.granted"
CLAIM_GRANTED_TIMEOUT_S = 2.0
"""How long a claim's retune waits for the hub to acknowledge the claim."""


async def tell_hub_claim_granted(host: str, port: int, expires_at_ms: int) -> None:
    """Have the radio hub record the claim and let go of the dongle's tuning; wait for it to say so.

    Never fails the acquire: with no hub to answer (not deployed, down, or
    slow past `CLAIM_GRANTED_TIMEOUT_S`) there is no hub connection holding the
    tuning token either, so the retune is safe to send. Logged, because a hub
    that is up but not answering would be retuning a claimed dongle.
    """
    try:
        reply = await bus.request(
            CLAIM_GRANTED_SUBJECT,
            {"host": host, "port": port, "expires_at": expires_at_ms},
            timeout=CLAIM_GRANTED_TIMEOUT_S,
        )
    except (LookupError, TimeoutError, RuntimeError) as error:
        # No responder (no hub composed), no reply in time, or the hub's
        # handler failed.
        logger.warning("The radio hub did not acknowledge the claim on %s:%s: %s", host, port, error)
        return
    if not (isinstance(reply, dict) and reply.get("ok")):
        logger.warning("The radio hub refused the claim on %s:%s: %r", host, port, reply)
