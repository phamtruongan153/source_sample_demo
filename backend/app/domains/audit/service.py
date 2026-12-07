"""Audit service: the only writer of `audit_logs`.

`record()` only flushes; it joins the caller's transaction so that a mutation
and its audit event commit (or roll back) together.
"""

from __future__ import annotations

import uuid
from typing import Any, Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.context import get_request_id
from app.core.exceptions import NotFoundError
from app.core.logging import REDACTED, SENSITIVE_KEY
from app.domains.audit.models import AuditLog
from app.domains.audit.repository import AuditRepository
from app.domains.audit.schemas import AuditLogFilters, AuditLogRead, AuditOutcome
from app.shared.pagination import Page, PageParams, PaginationMeta


class AuditActor(Protocol):
    """Anything that identifies who acted (auth's Principal satisfies this)."""

    @property
    def user_id(self) -> uuid.UUID: ...

    @property
    def email(self) -> str: ...


def redact_metadata(value: Any, key: str | None = None) -> Any:
    """Drop secrets/tokens/passwords from audit metadata by key name."""
    if key is not None and SENSITIVE_KEY.search(key):
        return REDACTED
    if isinstance(value, dict):
        return {str(k): redact_metadata(v, str(k)) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [redact_metadata(v) for v in value]
    if isinstance(value, uuid.UUID):
        return str(value)
    return value


class AuditService:
    def __init__(self, session: AsyncSession) -> None:
        self.repository = AuditRepository(session)

    async def record(
        self,
        *,
        action: str,
        resource_type: str,
        resource_id: str | uuid.UUID | None = None,
        actor: AuditActor | None = None,
        actor_email: str | None = None,
        outcome: AuditOutcome = AuditOutcome.SUCCESS,
        metadata: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            actor_id=actor.user_id if actor else None,
            actor_email=actor.email if actor else actor_email,
            action=action,
            resource_type=resource_type,
            resource_id=str(resource_id) if resource_id is not None else None,
            outcome=outcome.value,
            request_id=get_request_id(),
            metadata_redacted=redact_metadata(metadata or {}),
        )
        return await self.repository.add(entry)

    async def list(self, filters: AuditLogFilters, page: PageParams) -> Page[AuditLogRead]:
        rows, total = await self.repository.search(filters, page.offset, page.page_size)
        return Page(
            data=[AuditLogRead.model_validate(r) for r in rows],
            pagination=PaginationMeta(page=page.page, page_size=page.page_size, total=total),
        )

    async def get(self, entry_id: uuid.UUID) -> AuditLogRead:
        entry = await self.repository.get(entry_id)
        if entry is None:
            raise NotFoundError(code="AUDIT_LOG_NOT_FOUND")
        return AuditLogRead.model_validate(entry)
