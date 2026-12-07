"""Request guards shared by every domain router.

- `get_principal`: resolves the session cookie; for unsafe methods it also
  enforces CSRF (trusted Origin + synchronizer token). Every authenticated
  mutation therefore gets CSRF protection by default.
- `require_permission(code)`: default-deny RBAC check on top of `get_principal`.
- `require_trusted_origin`: Origin check for public unsafe endpoints (login...).
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from functools import lru_cache
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.exceptions import PermissionDeniedError, UnauthenticatedError
from app.core.rate_limit import rate_limiter
from app.core.security import constant_time_equals
from app.db.session import get_db
from app.domains.auth.schemas import Principal
from app.domains.auth.service import AuthService
from app.integrations.mail import MailSender, build_mail_sender

logger = logging.getLogger(__name__)

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
CSRF_HEADER = "x-csrf-token"


@lru_cache
def get_mail_sender() -> MailSender:
    return build_mail_sender(get_settings())


def get_auth_service(
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    mail_sender: Annotated[MailSender, Depends(get_mail_sender)],
) -> AuthService:
    return AuthService(db, settings, mail_sender=mail_sender, rate_limiter=rate_limiter)


def get_session_revoker(service: Annotated[AuthService, Depends(get_auth_service)]) -> AuthService:
    return service


def client_ip(request: Request) -> str:
    # Uvicorn applies X-Forwarded-For only from FORWARDED_ALLOW_IPS (trusted proxies).
    return request.client.host if request.client else "unknown"


def _request_origin(request: Request) -> str | None:
    origin = request.headers.get("origin")
    if origin:
        return origin.rstrip("/")
    referer = request.headers.get("referer")
    if referer:
        parts = urlsplit(referer)
        return f"{parts.scheme}://{parts.netloc}"
    return None


def _ensure_trusted_origin(request: Request, settings: Settings) -> None:
    origin = _request_origin(request)
    if origin is not None and origin not in settings.allowed_origins:
        raise PermissionDeniedError("Nguồn yêu cầu không hợp lệ", code="CSRF_ORIGIN_MISMATCH")


async def require_trusted_origin(
    request: Request, settings: Annotated[Settings, Depends(get_settings)]
) -> None:
    _ensure_trusted_origin(request, settings)


async def get_principal(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    service: Annotated[AuthService, Depends(get_auth_service)],
) -> Principal:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise UnauthenticatedError
    principal = await service.authenticate(token)
    if request.method not in SAFE_METHODS:
        _ensure_trusted_origin(request, settings)
        sent = request.headers.get(CSRF_HEADER, "")
        if not sent or not constant_time_equals(sent, service.csrf_token(token)):
            raise PermissionDeniedError("CSRF token không hợp lệ", code="CSRF_INVALID")
    return principal


CurrentPrincipal = Annotated[Principal, Depends(get_principal)]


def require_permission(*codes: str) -> Callable[..., Awaitable[Principal]]:
    required = frozenset(codes)

    async def dependency(request: Request, principal: CurrentPrincipal) -> Principal:
        missing = required - principal.permissions
        if missing:
            logger.warning(
                "permission_denied",
                extra={
                    "user_id": str(principal.user_id),
                    "missing": sorted(missing),
                    "path": request.url.path,
                },
            )
            raise PermissionDeniedError(details=[{"permission": code} for code in sorted(missing)])
        return principal

    dependency.__name__ = f"require_{'_'.join(sorted(required)).replace(':', '_')}"
    return dependency
