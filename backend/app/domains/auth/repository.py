from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import PasswordResetToken, UserSession


class AuthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, entity: UserSession | PasswordResetToken) -> None:
        self.session.add(entity)
        await self.session.flush()

    async def get_session_by_hash(self, token_hash: str) -> UserSession | None:
        return await self.session.scalar(
            select(UserSession).where(UserSession.token_hash == token_hash)
        )

    async def revoke_sessions(
        self, user_id: uuid.UUID, now: datetime, except_id: uuid.UUID | None = None
    ) -> int:
        stmt = (
            update(UserSession)
            .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        if except_id is not None:
            stmt = stmt.where(UserSession.id != except_id)
        result = await self.session.execute(stmt.execution_options(synchronize_session=False))
        return int(getattr(result, "rowcount", 0) or 0)

    async def invalidate_reset_tokens(self, user_id: uuid.UUID, now: datetime) -> None:
        await self.session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user_id, PasswordResetToken.consumed_at.is_(None))
            .values(consumed_at=now)
        )

    async def consume_reset_token(self, token_hash: str, now: datetime) -> uuid.UUID | None:
        """Atomically mark a valid token as used; returns its user id (one-time use)."""
        result = await self.session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.token_hash == token_hash,
                PasswordResetToken.consumed_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .values(consumed_at=now)
            .returning(PasswordResetToken.user_id)
        )
        return result.scalar_one_or_none()
