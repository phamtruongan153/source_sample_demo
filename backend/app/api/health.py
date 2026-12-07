"""Liveness/readiness probes. Minimal output, no configuration disclosure."""

import asyncio
import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.db.session import get_engine

router = APIRouter(prefix="/health", tags=["health"])
logger = logging.getLogger(__name__)


@router.get("/live")
async def live() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready", response_model=None)
async def ready() -> JSONResponse | dict[str, str]:
    try:
        async with asyncio.timeout(2):
            async with get_engine().connect() as conn:
                await conn.execute(text("SELECT 1"))
    except Exception as exc:
        logger.warning("readiness_failed", extra={"error_type": type(exc).__name__})
        return JSONResponse({"status": "unavailable"}, status_code=503)
    return {"status": "ok"}
