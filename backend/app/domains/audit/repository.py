from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.audit.models import AuditLog
from app.domains.audit.schemas import AuditLogFilters


class AuditRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, entry: AuditLog) -> AuditLog:
        self.session.add(entry)
        await self.session.flush()
        return entry

    async def get(self, entry_id: uuid.UUID) -> AuditLog | None:
        return await self.session.get(AuditLog, entry_id)

    async def search(
        self, filters: AuditLogFilters, offset: int, limit: int
    ) -> tuple[Sequence[AuditLog], int]:
        conditions = self._conditions(filters)
        total = await self.session.scalar(
            select(func.count()).select_from(AuditLog).where(*conditions)
        )
        rows = await self.session.scalars(
            select(AuditLog)
            .where(*conditions)
            .order_by(AuditLog.occurred_at.desc(), AuditLog.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return rows.all(), int(total or 0)

    @staticmethod
    def _conditions(f: AuditLogFilters) -> list[ColumnElement[bool]]:
        conditions: list[ColumnElement[bool]] = []
        if f.actor_id:
            conditions.append(AuditLog.actor_id == f.actor_id)
        if f.action:
            conditions.append(AuditLog.action == f.action)
        if f.resource_type:
            conditions.append(AuditLog.resource_type == f.resource_type)
        if f.resource_id:
            conditions.append(AuditLog.resource_id == f.resource_id)
        if f.outcome:
            conditions.append(AuditLog.outcome == f.outcome.value)
        if f.occurred_from:
            conditions.append(AuditLog.occurred_at >= f.occurred_from)
        if f.occurred_to:
            conditions.append(AuditLog.occurred_at <= f.occurred_to)
        return conditions
