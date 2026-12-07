from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.users.models import User

SORTABLE = {"email": User.email, "full_name": User.full_name, "created_at": User.created_at}


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: uuid.UUID) -> User | None:
        return await self.session.get(User, user_id)

    async def get_by_email(self, email: str) -> User | None:
        return await self.session.scalar(select(User).where(User.email == email))

    async def add(self, user: User) -> User:
        self.session.add(user)
        await self.session.flush()
        return user

    async def search(
        self,
        *,
        q: str | None,
        status: str | None,
        sort: str,
        descending: bool,
        offset: int,
        limit: int,
    ) -> tuple[Sequence[User], int]:
        query = select(User)
        if q:
            pattern = f"%{q}%"
            query = query.where(or_(User.email.ilike(pattern), User.full_name.ilike(pattern)))
        if status:
            query = query.where(User.status == status)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        column = SORTABLE[sort]
        order = column.desc() if descending else column.asc()
        rows = await self.session.scalars(
            query.order_by(order, User.id).offset(offset).limit(limit)
        )
        return rows.all(), int(total or 0)

    async def count_active(self, user_ids: Iterable[uuid.UUID]) -> int:
        ids = list(user_ids)
        if not ids:
            return 0
        count = await self.session.scalar(
            select(func.count()).select_from(User).where(User.id.in_(ids), User.status == "active")
        )
        return int(count or 0)

    async def touch_login(self, user: User, at: datetime) -> None:
        user.last_login_at = at
        await self.session.flush()
