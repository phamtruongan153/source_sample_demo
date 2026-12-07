"""User management business rules.

- e-mail is normalised to lower case and unique (DB constraint is the source of truth);
- disabling a user requires `users:disable`, revokes their sessions and cannot
  target yourself or the last active administrator;
- role assignment cannot grant permissions the actor does not hold;
- no hard delete (users are disabled instead).
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.core.security import hash_password, password_policy_violations
from app.db.session import transactional
from app.domains.audit import AuditService
from app.domains.roles import ADMIN_ROLE_CODE, RoleActor, RoleGrant, RoleService, RoleSummary
from app.domains.users.models import User
from app.domains.users.repository import UserRepository
from app.domains.users.schemas import (
    UserAccount,
    UserCreate,
    UserRead,
    UserStatus,
    UserUpdate,
)
from app.shared.pagination import Page, PageParams, PaginationMeta


class SessionRevoker(Protocol):
    """Port implemented by the auth domain; injected at the composition root."""

    async def revoke_all_for_user(
        self, user_id: uuid.UUID, *, except_session_id: uuid.UUID | None = None
    ) -> int: ...


class WeakPasswordError(AppError):
    status_code = 422
    code = "WEAK_PASSWORD"
    message = "Mật khẩu không đáp ứng chính sách"


def ensure_password_policy(password: str, settings: Settings, field: str = "password") -> None:
    problems = password_policy_violations(password, settings.password_min_length)
    if problems:
        raise WeakPasswordError(details=[{"field": field, "code": c} for c in problems])


class UserService:
    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        session_revoker: SessionRevoker | None = None,
        roles: RoleService | None = None,
        audit: AuditService | None = None,
    ) -> None:
        self.session = session
        self.settings = settings
        self.repository = UserRepository(session)
        self.audit = audit or AuditService(session)
        self.roles = roles or RoleService(session, self.audit)
        self.session_revoker = session_revoker

    # --- public interface for the auth domain ------------------------------
    async def find_account_by_email(self, email: str) -> UserAccount | None:
        user = await self.repository.get_by_email(email.strip().lower())
        return self._account(user) if user else None

    async def find_account(self, user_id: uuid.UUID) -> UserAccount | None:
        user = await self.repository.get(user_id)
        return self._account(user) if user else None

    async def set_password_hash(self, user_id: uuid.UUID, password_hash: str) -> None:
        """Flush only — the auth service owns the surrounding transaction."""
        user = await self._get_or_404(user_id)
        user.password_hash = password_hash
        await self.session.flush()

    async def mark_login(self, user_id: uuid.UUID) -> None:
        user = await self._get_or_404(user_id)
        await self.repository.touch_login(user, datetime.now(UTC))

    # --- API use cases -------------------------------------------------------
    async def list_users(
        self,
        *,
        q: str | None,
        status: UserStatus | None,
        sort: str,
        descending: bool,
        page: PageParams,
    ) -> Page[UserRead]:
        users, total = await self.repository.search(
            q=q,
            status=status.value if status else None,
            sort=sort,
            descending=descending,
            offset=page.offset,
            limit=page.page_size,
        )
        roles = await self.roles.roles_for_users(u.id for u in users)
        return Page(
            data=[self._to_read(u, roles.get(u.id, [])) for u in users],
            pagination=PaginationMeta(page=page.page, page_size=page.page_size, total=total),
        )

    async def get_user(self, user_id: uuid.UUID) -> UserRead:
        user = await self._get_or_404(user_id)
        roles = await self.roles.roles_for_users([user.id])
        return self._to_read(user, roles.get(user.id, []))

    async def create_user(self, actor: RoleActor, data: UserCreate) -> UserRead:
        ensure_password_policy(data.password, self.settings)
        email = data.email.strip().lower()
        async with transactional(self.session):
            roles = await self.roles.resolve_roles(data.role_ids)
            self._ensure_can_grant(actor, roles)
            if await self.repository.get_by_email(email):
                raise ConflictError("Email đã được sử dụng", code="EMAIL_TAKEN")
            user = User(
                email=email, full_name=data.full_name, password_hash=hash_password(data.password)
            )
            try:
                await self.repository.add(user)
            except IntegrityError:
                raise ConflictError("Email đã được sử dụng", code="EMAIL_TAKEN") from None
            await self.roles.replace_user_roles(user.id, [r.id for r in roles])
            await self.audit.record(
                action="user.created",
                resource_type="user",
                resource_id=user.id,
                actor=actor,
                metadata={"after": {"email": email, "roles": sorted(r.code for r in roles)}},
            )
        return await self.get_user(user.id)

    async def update_user(self, actor: RoleActor, user_id: uuid.UUID, data: UserUpdate) -> UserRead:
        async with transactional(self.session):
            user = await self._get_or_404(user_id)
            before = {"full_name": user.full_name, "status": user.status}
            changes = data.model_dump(exclude_unset=True, exclude_none=True)
            new_status = changes.get("status")
            if new_status is not None and new_status != user.status:
                await self._ensure_status_change_allowed(actor, user, UserStatus(new_status))
            for field, value in changes.items():
                setattr(user, field, value.value if isinstance(value, UserStatus) else value)
            await self.session.flush()
            if new_status == UserStatus.DISABLED and before["status"] != UserStatus.DISABLED:
                await self._revoke_sessions(user.id)
            await self.audit.record(
                action="user.updated",
                resource_type="user",
                resource_id=user.id,
                actor=actor,
                metadata={"before": before, "after": {k: str(v) for k, v in changes.items()}},
            )
        return await self.get_user(user_id)

    async def set_roles(
        self, actor: RoleActor, user_id: uuid.UUID, role_ids: list[uuid.UUID]
    ) -> UserRead:
        async with transactional(self.session):
            user = await self._get_or_404(user_id)
            roles = await self.roles.resolve_roles(role_ids)
            current = (await self.roles.roles_for_users([user.id])).get(user.id, [])
            current_ids = {r.id for r in current}
            added = [r for r in roles if r.id not in current_ids]
            self._ensure_can_grant(actor, added)
            removing_admin = any(r.code == ADMIN_ROLE_CODE for r in current) and not any(
                r.code == ADMIN_ROLE_CODE for r in roles
            )
            if removing_admin:
                await self._ensure_not_last_admin(user)
            await self.roles.replace_user_roles(user.id, [r.id for r in roles])
            await self.audit.record(
                action="user.roles_updated",
                resource_type="user",
                resource_id=user.id,
                actor=actor,
                metadata={
                    "before": sorted(r.code for r in current),
                    "after": sorted(r.code for r in roles),
                },
            )
        return await self.get_user(user_id)

    # --- helpers --------------------------------------------------------------
    async def _ensure_status_change_allowed(
        self, actor: RoleActor, user: User, status: UserStatus
    ) -> None:
        if "users:disable" not in actor.permissions:
            raise PermissionDeniedError(code="FORBIDDEN")
        if status == UserStatus.DISABLED:
            if user.id == actor.user_id:
                raise ConflictError(
                    "Không thể tự khóa tài khoản của mình", code="CANNOT_DISABLE_SELF"
                )
            await self._ensure_not_last_admin(user)

    async def _ensure_not_last_admin(self, user: User) -> None:
        admin_ids = await self.roles.user_ids_with_admin_role()
        if user.id in admin_ids and user.status == UserStatus.ACTIVE:
            if await self.repository.count_active(admin_ids) <= 1:
                raise ConflictError(
                    "Không thể khóa hoặc gỡ quyền quản trị viên cuối cùng", code="LAST_ADMIN"
                )

    @staticmethod
    def _ensure_can_grant(actor: RoleActor, roles: Sequence[RoleGrant]) -> None:
        for role in roles:
            if set(role.permission_codes) - actor.permissions:
                raise PermissionDeniedError(
                    "Không thể gán vai trò có quyền vượt quá quyền của bạn",
                    code="PRIVILEGE_ESCALATION",
                )

    async def _revoke_sessions(self, user_id: uuid.UUID) -> None:
        if self.session_revoker is not None:
            await self.session_revoker.revoke_all_for_user(user_id)

    async def _get_or_404(self, user_id: uuid.UUID) -> User:
        user = await self.repository.get(user_id)
        if user is None:
            raise NotFoundError(code="USER_NOT_FOUND")
        return user

    @staticmethod
    def _account(user: User) -> UserAccount:
        return UserAccount(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            status=user.status,
            password_hash=user.password_hash,
        )

    @staticmethod
    def _to_read(user: User, roles: Sequence[RoleSummary]) -> UserRead:
        return UserRead.model_validate(
            {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "status": user.status,
                "last_login_at": user.last_login_at,
                "roles": roles,
                "created_at": user.created_at,
                "updated_at": user.updated_at,
            }
        )
