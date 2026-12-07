"""Authentication: session lifecycle, CSRF token, password reset/change.

Policy (configurable via Settings):
- opaque 256-bit session token in an HttpOnly cookie, SHA-256 stored server-side;
- idle timeout `SESSION_IDLE_MINUTES`, absolute lifetime `SESSION_MAX_HOURS`;
- new session on every login and on password change (rotation);
- disabling a user / resetting a password revokes all of their sessions;
- reset tokens are hashed, one-time and short-lived; forgot-password never
  reveals whether an account exists.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import AppError, RateLimitedError, UnauthenticatedError
from app.core.rate_limit import RateLimiter
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    csrf_token_for,
    generate_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    verify_password,
)
from app.db.session import transactional
from app.domains.audit import AuditOutcome, AuditService
from app.domains.auth.models import PasswordResetToken, UserSession
from app.domains.auth.repository import AuthRepository
from app.domains.auth.schemas import MeRead, Principal
from app.domains.roles import RoleService
from app.domains.users import UserService, ensure_password_policy
from app.integrations.mail import MailDeliveryError, MailMessage, MailSender

logger = logging.getLogger(__name__)

LAST_SEEN_RESOLUTION = timedelta(seconds=60)


class InvalidCredentialsError(AppError):
    status_code = 401
    code = "INVALID_CREDENTIALS"
    message = "Email hoặc mật khẩu không đúng"


class InvalidResetTokenError(AppError):
    code = "INVALID_RESET_TOKEN"
    message = "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn"


class InvalidCurrentPasswordError(AppError):
    code = "INVALID_CURRENT_PASSWORD"
    message = "Mật khẩu hiện tại không đúng"


@dataclass(frozen=True)
class IssuedSession:
    token: str
    csrf_token: str
    principal: Principal


def _now() -> datetime:
    return datetime.now(UTC)


class AuthService:
    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        mail_sender: MailSender,
        rate_limiter: RateLimiter,
    ) -> None:
        self.session = session
        self.settings = settings
        self.mail_sender = mail_sender
        self.rate_limiter = rate_limiter
        self.repository = AuthRepository(session)
        self.audit = AuditService(session)
        self.roles = RoleService(session, self.audit)
        self.users = UserService(
            session, settings, session_revoker=self, roles=self.roles, audit=self.audit
        )

    # --- login / logout ------------------------------------------------------
    async def login(self, email: str, password: str, client_ip: str) -> IssuedSession:
        email = email.strip().lower()
        await self._limit(
            f"login:{client_ip}:{email}",
            self.settings.login_rate_limit,
            self.settings.login_rate_window_seconds,
        )
        await self._limit(
            f"login-ip:{client_ip}",
            self.settings.login_rate_limit * 5,
            self.settings.login_rate_window_seconds,
        )

        account = await self.users.find_account_by_email(email)
        # Always run one Argon2 verification to keep timing uniform.
        valid = verify_password(account.password_hash if account else DUMMY_PASSWORD_HASH, password)
        if account is None or not valid or not account.is_active:
            reason = (
                "unknown_user" if account is None else ("bad_password" if not valid else "inactive")
            )
            async with transactional(self.session):
                await self.audit.record(
                    action="auth.login",
                    resource_type="session",
                    resource_id=account.id if account else None,
                    actor_email=account.email if account else None,
                    outcome=AuditOutcome.FAILURE,
                    metadata={"reason": reason},
                )
            raise InvalidCredentialsError

        async with transactional(self.session):
            if password_needs_rehash(account.password_hash):
                await self.users.set_password_hash(account.id, hash_password(password))
            issued = await self._issue_session(account.id)
            await self.users.mark_login(account.id)
            await self.audit.record(
                action="auth.login",
                resource_type="session",
                resource_id=issued.principal.session_id,
                actor=issued.principal,
            )
        return issued

    async def logout(self, principal: Principal) -> None:
        async with transactional(self.session):
            db_session = await self.session.get(UserSession, principal.session_id)
            if db_session is not None and db_session.revoked_at is None:
                db_session.revoked_at = _now()
            await self.audit.record(
                action="auth.logout",
                resource_type="session",
                resource_id=principal.session_id,
                actor=principal,
            )

    # --- session resolution ----------------------------------------------------
    async def authenticate(self, token: str) -> Principal:
        db_session = await self.repository.get_session_by_hash(hash_token(token))
        now = _now()
        if db_session is None or db_session.revoked_at is not None or db_session.expires_at <= now:
            raise UnauthenticatedError(code="SESSION_EXPIRED")
        if now - db_session.last_seen_at > timedelta(minutes=self.settings.session_idle_minutes):
            raise UnauthenticatedError(code="SESSION_EXPIRED")
        account = await self.users.find_account(db_session.user_id)
        if account is None or not account.is_active:
            raise UnauthenticatedError(code="SESSION_EXPIRED")
        if now - db_session.last_seen_at > LAST_SEEN_RESOLUTION:
            async with transactional(self.session):
                db_session.last_seen_at = now
        permissions = await self.roles.permission_codes_for_user(account.id)
        return Principal(
            session_id=db_session.id,
            user_id=account.id,
            email=account.email,
            full_name=account.full_name,
            permissions=permissions,
        )

    def csrf_token(self, session_token: str) -> str:
        return csrf_token_for(session_token, self.settings.session_secret.get_secret_value())

    async def me(self, principal: Principal) -> MeRead:
        roles = await self.roles.roles_for_users([principal.user_id])
        return MeRead(
            id=principal.user_id,
            email=principal.email,
            full_name=principal.full_name,
            roles=roles.get(principal.user_id, []),
            permissions=sorted(principal.permissions),
        )

    async def revoke_all_for_user(
        self, user_id: uuid.UUID, *, except_session_id: uuid.UUID | None = None
    ) -> int:
        """SessionRevoker port used by the users domain (joins caller's transaction)."""
        return await self.repository.revoke_sessions(user_id, _now(), except_session_id)

    # --- passwords -------------------------------------------------------------
    async def request_password_reset(self, email: str, client_ip: str) -> None:
        email = email.strip().lower()
        await self._limit(
            f"reset:{client_ip}:{email}",
            self.settings.reset_rate_limit,
            self.settings.reset_rate_window_seconds,
        )
        await self._limit(
            f"reset-ip:{client_ip}",
            self.settings.reset_rate_limit * 4,
            self.settings.reset_rate_window_seconds,
        )

        account = await self.users.find_account_by_email(email)
        if account is None or not account.is_active:
            logger.info("password_reset_requested_for_unknown_or_inactive_account")
            return
        token = generate_token()
        now = _now()
        async with transactional(self.session):
            await self.repository.invalidate_reset_tokens(account.id, now)
            await self.repository.add(
                PasswordResetToken(
                    token_hash=hash_token(token),
                    user_id=account.id,
                    expires_at=now + timedelta(minutes=self.settings.password_reset_minutes),
                )
            )
            await self.audit.record(
                action="auth.password_reset_requested",
                resource_type="user",
                resource_id=account.id,
                actor_email=account.email,
            )
        # Network I/O happens after commit: never hold a DB transaction open for it.
        link = f"{self.settings.app_base_url.rstrip('/')}/reset-password?token={token}"
        try:
            await self.mail_sender.send(
                MailMessage(
                    to=account.email,
                    subject=f"[{self.settings.app_name}] Đặt lại mật khẩu",
                    body=(
                        f"Xin chào {account.full_name},\n\n"
                        f"Mở liên kết sau để đặt lại mật khẩu (hết hạn sau "
                        f"{self.settings.password_reset_minutes} phút):\n{link}\n\n"
                        "Nếu bạn không yêu cầu, hãy bỏ qua email này."
                    ),
                )
            )
        except MailDeliveryError:
            logger.error("password_reset_mail_failed")

    async def reset_password(self, token: str, new_password: str, client_ip: str) -> None:
        await self._limit(
            f"reset-consume:{client_ip}",
            self.settings.reset_rate_limit * 4,
            self.settings.reset_rate_window_seconds,
        )
        ensure_password_policy(new_password, self.settings, field="new_password")
        now = _now()
        async with transactional(self.session):
            user_id = await self.repository.consume_reset_token(hash_token(token), now)
            account = await self.users.find_account(user_id) if user_id else None
            if account is None or not account.is_active:
                raise InvalidResetTokenError
            await self.users.set_password_hash(account.id, hash_password(new_password))
            await self.repository.invalidate_reset_tokens(account.id, now)
            revoked = await self.repository.revoke_sessions(account.id, now)
            await self.audit.record(
                action="auth.password_reset",
                resource_type="user",
                resource_id=account.id,
                actor_email=account.email,
                metadata={"sessions_revoked": revoked},
            )

    async def change_password(self, principal: Principal, current: str, new: str) -> IssuedSession:
        account = await self.users.find_account(principal.user_id)
        if account is None or not verify_password(account.password_hash, current):
            raise InvalidCurrentPasswordError(
                details=[{"field": "current_password", "code": "INVALID"}]
            )
        ensure_password_policy(new, self.settings, field="new_password")
        if verify_password(account.password_hash, new):
            raise AppError(
                "Mật khẩu mới phải khác mật khẩu hiện tại",
                code="PASSWORD_REUSED",
                details=[{"field": "new_password", "code": "PASSWORD_REUSED"}],
            )
        async with transactional(self.session):
            await self.users.set_password_hash(account.id, hash_password(new))
            revoked = await self.repository.revoke_sessions(account.id, _now())
            issued = await self._issue_session(account.id, permissions=principal.permissions)
            await self.audit.record(
                action="auth.password_changed",
                resource_type="user",
                resource_id=account.id,
                actor=principal,
                metadata={"sessions_revoked": revoked},
            )
        return issued

    # --- helpers ---------------------------------------------------------------
    async def _issue_session(
        self, user_id: uuid.UUID, permissions: frozenset[str] | None = None
    ) -> IssuedSession:
        account = await self.users.find_account(user_id)
        assert account is not None
        token = generate_token()
        now = _now()
        db_session = UserSession(
            token_hash=hash_token(token),
            user_id=user_id,
            last_seen_at=now,
            expires_at=now + timedelta(hours=self.settings.session_max_hours),
        )
        await self.repository.add(db_session)
        if permissions is None:
            permissions = await self.roles.permission_codes_for_user(user_id)
        principal = Principal(
            session_id=db_session.id,
            user_id=user_id,
            email=account.email,
            full_name=account.full_name,
            permissions=permissions,
        )
        return IssuedSession(token=token, csrf_token=self.csrf_token(token), principal=principal)

    async def _limit(self, key: str, limit: int, window: int) -> None:
        retry_after = await self.rate_limiter.hit(key, limit, window)
        if retry_after is not None:
            logger.warning("rate_limited", extra={"limiter": key.split(":", 1)[0]})
            raise RateLimitedError(retry_after)
