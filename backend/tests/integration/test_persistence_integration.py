"""Integration tests on real PostgreSQL: constraints, transactions, audit atomicity."""

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.db.session import get_sessionmaker
from app.domains.audit.models import AuditLog
from app.domains.roles import RoleService
from app.domains.sample.models import Product
from app.domains.sample.schemas import ProductCreate
from app.domains.sample.service import ProductService
from app.domains.users.models import User
from tests.conftest import create_user


class Actor:
    user_id = uuid.uuid4()
    email = "actor@example.com"


async def test_db_rejects_negative_price_and_lowercase_sku(db):
    db.add(Product(sku="OK-1", name="x", price=Decimal("-1")))
    with pytest.raises(IntegrityError):
        await db.flush()
    await db.rollback()
    db.add(Product(sku="lower", name="x", price=Decimal("1")))
    with pytest.raises(IntegrityError):
        await db.flush()


async def test_db_enforces_unique_sku(db):
    db.add_all(
        [
            Product(sku="U-1", name="a", price=Decimal(1)),
            Product(sku="U-1", name="b", price=Decimal(1)),
        ]
    )
    with pytest.raises(IntegrityError):
        await db.flush()


async def test_db_enforces_lowercase_unique_email(db):
    db.add(User(email="Mixed@Example.com", full_name="x", password_hash="h"))
    with pytest.raises(IntegrityError):
        await db.flush()


async def test_audit_failure_rolls_back_mutation(monkeypatch):
    """A mandatory audit write that fails must roll back the business mutation."""
    async with get_sessionmaker()() as session:
        service = ProductService(session)

        async def broken_record(**_: object) -> None:
            raise RuntimeError("audit store down")

        monkeypatch.setattr(service.audit, "record", broken_record)
        with pytest.raises(RuntimeError):
            await service.create_product(
                Actor(), ProductCreate(sku="RB-1", name="x", price=Decimal(1))
            )

    async with get_sessionmaker()() as session:
        assert await session.scalar(select(func.count()).select_from(Product)) == 0
        assert await session.scalar(select(func.count()).select_from(AuditLog)) == 0


async def test_mutation_and_audit_commit_together():
    user = await create_user("actor@example.com")
    actor = Actor()
    actor.user_id = user.id
    async with get_sessionmaker()() as session:
        product = await ProductService(session).create_product(
            actor, ProductCreate(sku="OK-2", name="x", price=Decimal("2.50"))
        )
    async with get_sessionmaker()() as session:
        log = (
            await session.scalars(select(AuditLog).where(AuditLog.resource_id == str(product.id)))
        ).one()
        assert log.action == "sample.product_created" and log.actor_email == "actor@example.com"


async def test_catalogue_sync_is_idempotent(db):
    first = await RoleService(db).sync_catalogue()
    assert first == {"permissions": 0, "roles": 0}  # already seeded by fixture
    count = await db.scalar(text("SELECT count(*) FROM permissions"))
    assert count == 13


async def test_user_delete_keeps_audit_history(db):
    user = User(email="gone@example.com", full_name="x", password_hash="h")
    db.add(user)
    await db.flush()
    db.add(
        AuditLog(
            actor_id=user.id,
            actor_email=user.email,
            action="t",
            resource_type="t",
            outcome="success",
        )
    )
    await db.commit()
    await db.delete(user)
    await db.commit()
    log = (await db.scalars(select(AuditLog))).one()
    assert log.actor_id is None and log.actor_email == "gone@example.com"
