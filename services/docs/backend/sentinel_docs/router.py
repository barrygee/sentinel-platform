"""
Docs router — the getting-started guides the shell's `/docs/…` page renders.

Endpoints:
  GET /api/documentation/guides   — the app's own guide, or the platform's: markdown, keyed by guide

Not `/api/docs`: that is core's OpenAPI page.
"""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from sentinel_docs.library import GuidesMissing, app_guide_file, docs_source_root, read_guides

router = APIRouter(prefix="/api/documentation", tags=["documentation"])

# Revalidated on every load, so an edited guide shows straight away.
_REVALIDATE = {"Cache-Control": "no-cache"}


@router.get("/guides")
async def get_guides() -> JSONResponse:
    """Every guide's markdown; 503 when a guide is missing from this container."""
    try:
        guides = await asyncio.to_thread(read_guides, docs_source_root(), app_guide_file())
    except GuidesMissing as error:
        # The path is this machine's, not the caller's business.
        raise HTTPException(503, "documentation is not available") from error
    return JSONResponse({"guides": guides}, headers=_REVALIDATE)
