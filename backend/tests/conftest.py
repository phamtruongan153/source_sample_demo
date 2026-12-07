"""Test fixtures.

Uses a REAL PostgreSQL database (TEST_DATABASE_URL). The schema is created by
running Alembic from an empty database (downgrade base -> upgrade head) once per
session; every test starts from truncated tables + seeded permission catalogue.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path

import pytest

TEST_DB = os.environ.get(
    "TEST_DATABASE_URL",
    f"postgresql+asyncpg://{os.environ.get('USER', 'app')}@localhost:5432/lift_one_test",
)
os.environ.update(
    {
        "APP_ENV": "test",
        "APP_BASE_URL": "http://testserver.local",
        "DATABASE_URL": TEST_DB,
        "SESSION_SECRET": "test-session-secret-0123456789abcdef",
        "COOKIE_SECURE": "false",
        "MAIL_PROVIDER": "memory",
        "LOG_LEVEL": "WARNING",
    }
)

import httpx  # noqa: E402
from sqlalchemy import select, text  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.rate_limit import rate_limiter  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import dispose_engine, get_sessionmaker, init_engine  # noqa: E402
from app.domains.auth import get_mail_sender  # noqa: E402
from app.domains.roles import RoleService  # noqa: E402
from app.domains.roles.models import Permission, Role, user_roles  # noqa: E402
from app.domains.users.models import User  # noqa: E402
from app.integrations.mail import MemoryMailSender  # noqa: E402
from app.main import create_app  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
BASE_URL = "http://testserver.local"
PASSWORD = "Correct-Horse-42"
TABLES = (
    "audit_logs, sessions, password_reset_tokens, user_roles, role_permissions, "
    "system_settings, sample_products, roles, permissions, users"
)


def pytest_sessionstart(session: pytest.Session) -> None:
    """Migration smoke: clean downgrade + upgrade on the test database."""
    get_settings.cache_clear()
    for args in (["downgrade", "base"], ["upgrade", "head"]):
        subprocess.run(  # noqa: S603 - fixed argv
            [sys.executable, "-m", "alembic", *args],
            cwd=BACKEND_DIR,
            check=True,
            capture_output=True,
        )


@pytest.fixture(scope="session", autouse=True)
async def engine() -> AsyncIterator[None]:
    init_engine(get_settings())
    yield
    await dispose_engine()


@pytest.fixture(autouse=True)
async def clean_db(engine: None) -> AsyncIterator[None]:
    async with get_sessionmaker()() as session:
        await session.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))
        await session.commit()
        await RoleService(session).sync_catalogue()
    await rate_limiter.reset()
    outbox = get_mail_sender()
    assert isinstance(outbox, MemoryMailSender)
    outbox.outbox.clear()
    yield


@pytest.fixture
async def db() -> AsyncIterator[AsyncSession]:
    async with get_sessionmaker()() as session:
        yield session


@pytest.fixture
def outbox() -> MemoryMailSender:
    sender = get_mail_sender()
    assert isinstance(sender, MemoryMailSender)
    return sender


@pytest.fixture(scope="session")
def app():  # type: ignore[no-untyped-def]
    return create_app(get_settings())


@pytest.fixture
async def client(app) -> AsyncIterator[httpx.AsyncClient]:  # type: ignore[no-untyped-def]
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=BASE_URL) as c:
        yield c


@pytest.fixture
async def make_client(app):  # type: ignore[no-untyped-def]
    """Factory for extra independent clients (separate cookie jars)."""
    clients: list[httpx.AsyncClient] = []

    def _make() -> httpx.AsyncClient:
        c = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=BASE_URL)
        clients.append(c)
        return c

    yield _make
    for c in clients:
        await c.aclose()


@dataclass
class UserRecord:
    id: uuid.UUID
    email: str
    password: str


async def create_user(
    email: str,
    *,
    role_codes: tuple[str, ...] = (),
    permissions: tuple[str, ...] | None = None,
    status: str = "active",
    password: str = PASSWORD,
) -> UserRecord:
    """Insert a user directly. `permissions` creates an ad-hoc role with exactly those codes."""
    async with get_sessionmaker()() as session:
        user = User(
            email=email,
            full_name=email.split("@")[0],
            password_hash=hash_password(password),
            status=status,
        )
        session.add(user)
        await session.flush()
        role_ids: list[uuid.UUID] = []
        for code in role_codes:
            role = (
                await session.execute(text("SELECT id FROM roles WHERE code = :c"), {"c": code})
            ).scalar_one()
            role_ids.append(role)
        if permissions is not None:
            perms = (
                await session.scalars(select(Permission.id).where(Permission.code.in_(permissions)))
            ).all()
            role = Role(code=f"r-{uuid.uuid4().hex[:8]}", name="ad-hoc", description="")
            session.add(role)
            await session.flush()
            for pid in perms:
                await session.execute(
                    text("INSERT INTO role_permissions VALUES (:r, :p)"), {"r": role.id, "p": pid}
                )
            role_ids.append(role.id)
        for rid in role_ids:
            await session.execute(user_roles.insert().values(user_id=user.id, role_id=rid))
        await session.commit()
        return UserRecord(id=user.id, email=email, password=password)


async def login(client: httpx.AsyncClient, email: str, password: str = PASSWORD) -> str:
    """Log in and return the CSRF token; also sets it as a default header."""
    response = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    csrf = response.json()["csrf_token"]
    client.headers["X-CSRF-Token"] = csrf
    return str(csrf)


@pytest.fixture
async def admin(client: httpx.AsyncClient) -> UserRecord:
    record = await create_user("admin@example.com", role_codes=("admin",))
    await login(client, record.email)
    return record
