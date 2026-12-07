from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence

from sqlalchemy import delete, func, insert, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.roles.models import Permission, Role, role_permissions, user_roles


class RoleRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # --- permissions -----------------------------------------------------
    async def list_permissions(self) -> Sequence[Permission]:
        return (await self.session.scalars(select(Permission).order_by(Permission.code))).all()

    async def permissions_by_codes(self, codes: Iterable[str]) -> Sequence[Permission]:
        codes = list(codes)
        if not codes:
            return []
        return (
            await self.session.scalars(select(Permission).where(Permission.code.in_(codes)))
        ).all()

    async def get_permission_by_code(self, code: str) -> Permission | None:
        return await self.session.scalar(select(Permission).where(Permission.code == code))

    async def add(self, entity: Role | Permission) -> None:
        self.session.add(entity)
        await self.session.flush()

    # --- roles -----------------------------------------------------------
    async def get(self, role_id: uuid.UUID) -> Role | None:
        return await self.session.get(Role, role_id)

    async def get_by_code(self, code: str) -> Role | None:
        return await self.session.scalar(select(Role).where(Role.code == code))

    async def get_many(self, role_ids: Iterable[uuid.UUID]) -> Sequence[Role]:
        ids = list(role_ids)
        if not ids:
            return []
        return (await self.session.scalars(select(Role).where(Role.id.in_(ids)))).all()

    async def search(self, q: str | None, offset: int, limit: int) -> tuple[Sequence[Role], int]:
        query = select(Role)
        if q:
            pattern = f"%{q}%"
            query = query.where(or_(Role.code.ilike(pattern), Role.name.ilike(pattern)))
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.session.scalars(
            query.order_by(Role.is_system.desc(), Role.name, Role.id).offset(offset).limit(limit)
        )
        return rows.all(), int(total or 0)

    async def delete(self, role: Role) -> None:
        await self.session.delete(role)
        await self.session.flush()

    # --- assignments -----------------------------------------------------
    async def user_counts(self, role_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, int]:
        ids = list(role_ids)
        if not ids:
            return {}
        rows = await self.session.execute(
            select(user_roles.c.role_id, func.count())
            .where(user_roles.c.role_id.in_(ids))
            .group_by(user_roles.c.role_id)
        )
        return {role_id: int(count) for role_id, count in rows.all()}

    async def roles_for_users(self, user_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[Role]]:
        ids = list(user_ids)
        result: dict[uuid.UUID, list[Role]] = defaultdict(list)
        if not ids:
            return result
        rows = await self.session.execute(
            select(user_roles.c.user_id, Role)
            .join(Role, Role.id == user_roles.c.role_id)
            .where(user_roles.c.user_id.in_(ids))
            .order_by(Role.name)
        )
        for user_id, role in rows.all():
            result[user_id].append(role)
        return result

    async def permission_codes_for_user(self, user_id: uuid.UUID) -> set[str]:
        rows = await self.session.scalars(
            select(Permission.code)
            .join(role_permissions, role_permissions.c.permission_id == Permission.id)
            .join(user_roles, user_roles.c.role_id == role_permissions.c.role_id)
            .where(user_roles.c.user_id == user_id)
            .distinct()
        )
        return set(rows.all())

    async def user_ids_with_role(self, role_code: str) -> list[uuid.UUID]:
        rows = await self.session.scalars(
            select(user_roles.c.user_id)
            .join(Role, Role.id == user_roles.c.role_id)
            .where(Role.code == role_code)
        )
        return list(rows.all())

    async def replace_user_roles(self, user_id: uuid.UUID, role_ids: Iterable[uuid.UUID]) -> None:
        await self.session.execute(delete(user_roles).where(user_roles.c.user_id == user_id))
        values = [{"user_id": user_id, "role_id": rid} for rid in set(role_ids)]
        if values:
            await self.session.execute(insert(user_roles), values)
        await self.session.flush()
