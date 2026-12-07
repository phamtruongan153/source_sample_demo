"""Roles & permissions business rules (RBAC).

Rules enforced here (not only in the UI):
- system roles are read-only;
- an actor can only grant permissions they hold (no privilege escalation);
- a role still assigned to users cannot be deleted;
- permission codes must exist in the seeded catalogue.
"""

from __future__ import annotations

import uuid
from collections.abc import Collection, Iterable
from typing import Protocol

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.db.session import transactional
from app.domains.audit import AuditActor, AuditService
from app.domains.roles.catalogue import ADMIN_ROLE_CODE, PERMISSIONS, SYSTEM_ROLES
from app.domains.roles.models import Permission, Role
from app.domains.roles.repository import RoleRepository
from app.domains.roles.schemas import (
    PermissionRead,
    RoleCreate,
    RoleGrant,
    RoleRead,
    RoleSummary,
    RoleUpdate,
)
from app.shared.pagination import Page, PageParams, PaginationMeta


class RoleActor(AuditActor, Protocol):
    @property
    def permissions(self) -> frozenset[str]: ...


class UnknownPermissionError(AppError):
    status_code = 422
    code = "UNKNOWN_PERMISSION"
    message = "Mã quyền không tồn tại trong danh mục"


class RoleService:
    def __init__(self, session: AsyncSession, audit: AuditService | None = None) -> None:
        self.session = session
        self.repository = RoleRepository(session)
        self.audit = audit or AuditService(session)

    # --- queries used by other domains (public) ---------------------------
    async def permission_codes_for_user(self, user_id: uuid.UUID) -> frozenset[str]:
        return frozenset(await self.repository.permission_codes_for_user(user_id))

    async def roles_for_users(
        self, user_ids: Iterable[uuid.UUID]
    ) -> dict[uuid.UUID, list[RoleSummary]]:
        mapping = await self.repository.roles_for_users(user_ids)
        return {
            uid: [RoleSummary.model_validate(r) for r in roles] for uid, roles in mapping.items()
        }

    async def user_ids_with_admin_role(self) -> list[uuid.UUID]:
        return await self.repository.user_ids_with_role(ADMIN_ROLE_CODE)

    async def resolve_roles(self, role_ids: Collection[uuid.UUID]) -> list[RoleGrant]:
        roles = await self.repository.get_many(role_ids)
        if len(roles) != len(set(role_ids)):
            raise AppError(
                "Vai trò không tồn tại", code="UNKNOWN_ROLE", details=[{"field": "role_ids"}]
            )
        return [RoleGrant.model_validate(r) for r in roles]

    async def replace_user_roles(self, user_id: uuid.UUID, role_ids: Iterable[uuid.UUID]) -> None:
        """Persist assignments; caller (users service) owns the transaction + audit."""
        await self.repository.replace_user_roles(user_id, role_ids)

    # --- API use cases ----------------------------------------------------
    async def list_permissions(self) -> list[PermissionRead]:
        return [PermissionRead.model_validate(p) for p in await self.repository.list_permissions()]

    async def list_roles(self, q: str | None, page: PageParams) -> Page[RoleRead]:
        roles, total = await self.repository.search(q, page.offset, page.page_size)
        counts = await self.repository.user_counts(r.id for r in roles)
        return Page(
            data=[self._to_read(r, counts.get(r.id, 0)) for r in roles],
            pagination=PaginationMeta(page=page.page, page_size=page.page_size, total=total),
        )

    async def get_role(self, role_id: uuid.UUID) -> RoleRead:
        role = await self._get_or_404(role_id)
        counts = await self.repository.user_counts([role.id])
        return self._to_read(role, counts.get(role.id, 0))

    async def create_role(self, actor: RoleActor, data: RoleCreate) -> RoleRead:
        permissions = await self._resolve_grantable(actor, data.permission_codes)
        async with transactional(self.session):
            if await self.repository.get_by_code(data.code):
                raise ConflictError("Mã vai trò đã tồn tại", code="ROLE_CODE_TAKEN")
            role = Role(
                code=data.code,
                name=data.name,
                description=data.description,
                permissions=permissions,
            )
            try:
                await self.repository.add(role)
            except IntegrityError:
                raise ConflictError("Mã vai trò đã tồn tại", code="ROLE_CODE_TAKEN") from None
            await self.audit.record(
                action="role.created",
                resource_type="role",
                resource_id=role.id,
                actor=actor,
                metadata={"after": {"code": role.code, "permissions": role.permission_codes}},
            )
        return self._to_read(role, 0)

    async def update_role(self, actor: RoleActor, role_id: uuid.UUID, data: RoleUpdate) -> RoleRead:
        async with transactional(self.session):
            role = await self._get_mutable(role_id)
            before = {"name": role.name, "description": role.description}
            changes = data.model_dump(exclude_unset=True, exclude_none=True)
            for field, value in changes.items():
                setattr(role, field, value)
            await self.session.flush()
            await self.audit.record(
                action="role.updated",
                resource_type="role",
                resource_id=role.id,
                actor=actor,
                metadata={"before": before, "after": changes},
            )
        return await self.get_role(role_id)

    async def set_permissions(
        self, actor: RoleActor, role_id: uuid.UUID, codes: list[str]
    ) -> RoleRead:
        permissions = await self._resolve_grantable(actor, codes)
        async with transactional(self.session):
            role = await self._get_mutable(role_id)
            before = role.permission_codes
            # Removing a permission the actor does not hold is also escalation-adjacent:
            # it changes a privilege boundary the actor cannot see.
            removed = set(before) - set(codes)
            if removed - actor.permissions:
                raise PermissionDeniedError(
                    "Không thể thu hồi quyền bạn không sở hữu", code="PRIVILEGE_ESCALATION"
                )
            role.permissions = list(permissions)
            await self.session.flush()
            await self.audit.record(
                action="role.permissions_updated",
                resource_type="role",
                resource_id=role.id,
                actor=actor,
                metadata={"before": before, "after": sorted(codes)},
            )
        return await self.get_role(role_id)

    async def delete_role(self, actor: RoleActor, role_id: uuid.UUID) -> None:
        async with transactional(self.session):
            role = await self._get_mutable(role_id)
            if (await self.repository.user_counts([role.id])).get(role.id, 0) > 0:
                raise ConflictError("Vai trò đang được gán cho người dùng", code="ROLE_IN_USE")
            await self.audit.record(
                action="role.deleted",
                resource_type="role",
                resource_id=role.id,
                actor=actor,
                metadata={"before": {"code": role.code, "permissions": role.permission_codes}},
            )
            await self.repository.delete(role)

    # --- seeding ----------------------------------------------------------
    async def sync_catalogue(self) -> dict[str, int]:
        """Idempotently upsert catalogue permissions and system roles."""
        created = {"permissions": 0, "roles": 0}
        async with transactional(self.session):
            for code, description in PERMISSIONS.items():
                existing = await self.repository.get_permission_by_code(code)
                if existing is None:
                    await self.repository.add(Permission(code=code, description=description))
                    created["permissions"] += 1
                elif existing.description != description:
                    existing.description = description
            for code, spec in SYSTEM_ROLES.items():
                codes = spec["permissions"]
                assert isinstance(codes, list)
                permissions = list(await self.repository.permissions_by_codes(codes))
                role = await self.repository.get_by_code(code)
                if role is None:
                    role = Role(
                        code=code,
                        name=str(spec["name"]),
                        description=str(spec["description"]),
                        is_system=True,
                        permissions=permissions,
                    )
                    await self.repository.add(role)
                    created["roles"] += 1
                else:
                    role.is_system = True
                    role.permissions = permissions
            await self.session.flush()
        return created

    # --- helpers ----------------------------------------------------------
    async def _get_or_404(self, role_id: uuid.UUID) -> Role:
        role = await self.repository.get(role_id)
        if role is None:
            raise NotFoundError(code="ROLE_NOT_FOUND")
        return role

    async def _get_mutable(self, role_id: uuid.UUID) -> Role:
        role = await self._get_or_404(role_id)
        if role.is_system:
            raise ConflictError("Không thể thay đổi vai trò hệ thống", code="SYSTEM_ROLE_PROTECTED")
        return role

    async def _resolve_grantable(self, actor: RoleActor, codes: list[str]) -> list[Permission]:
        unique = set(codes)
        unknown = unique - set(PERMISSIONS)
        if unknown:
            raise UnknownPermissionError(
                details=[{"field": "permission_codes", "values": sorted(unknown)}]
            )
        if unique - actor.permissions:
            raise PermissionDeniedError(
                "Không thể cấp quyền mà bạn không sở hữu", code="PRIVILEGE_ESCALATION"
            )
        return list(await self.repository.permissions_by_codes(unique))

    @staticmethod
    def _to_read(role: Role, user_count: int) -> RoleRead:
        return RoleRead(
            id=role.id,
            code=role.code,
            name=role.name,
            is_system=role.is_system,
            description=role.description,
            permission_codes=role.permission_codes,
            user_count=user_count,
            created_at=role.created_at,
            updated_at=role.updated_at,
        )
