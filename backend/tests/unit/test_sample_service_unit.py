"""ProductService business rules with a fake repository (no database)."""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.core.exceptions import ConflictError, NotFoundError
from app.domains.sample.models import Product
from app.domains.sample.schemas import ProductCreate, ProductStatus, ProductUpdate
from app.domains.sample.service import ProductService, SkuTakenError


class FakeSession:
    def __init__(self) -> None:
        self.commits = 0
        self.rollbacks = 0

    async def commit(self) -> None:
        self.commits += 1

    async def rollback(self) -> None:
        self.rollbacks += 1

    async def flush(self) -> None:
        return None

    async def refresh(self, _: object) -> None:
        return None


class FakeRepository:
    def __init__(self) -> None:
        self.items: dict[uuid.UUID, Product] = {}

    async def get(self, product_id: uuid.UUID) -> Product | None:
        return self.items.get(product_id)

    async def get_by_sku(self, sku: str) -> Product | None:
        return next((p for p in self.items.values() if p.sku == sku), None)

    async def add(self, product: Product) -> Product:
        product.id = uuid.uuid4()
        product.version = 1
        product.created_at = product.updated_at = datetime.now(UTC)
        self.items[product.id] = product
        return product

    async def delete(self, product: Product) -> None:
        self.items.pop(product.id)


@dataclass
class FakeAudit:
    events: list[dict[str, object]] = field(default_factory=list)

    async def record(self, **kwargs: object) -> None:
        self.events.append(kwargs)


@dataclass(frozen=True)
class Actor:
    user_id: uuid.UUID = field(default_factory=uuid.uuid4)
    email: str = "actor@example.com"


@pytest.fixture
def service() -> tuple[ProductService, FakeRepository, FakeAudit, FakeSession]:
    session, repo, audit = FakeSession(), FakeRepository(), FakeAudit()
    svc = ProductService(session, audit=audit, repository=repo)  # type: ignore[arg-type]
    return svc, repo, audit, session


def _create(**overrides: object) -> ProductCreate:
    return ProductCreate.model_validate({"sku": "ab-1", "name": "A", "price": "10.50", **overrides})


def test_schema_normalises_sku_and_rejects_negative_price() -> None:
    assert _create().sku == "AB-1"
    with pytest.raises(ValueError):
        _create(price="-0.01")


async def test_create_records_audit_and_commits(service) -> None:
    svc, repo, audit, session = service
    product = await svc.create_product(Actor(), _create())
    assert product.price == Decimal("10.50")
    assert audit.events[0]["action"] == "sample.product_created"
    assert session.commits == 1 and len(repo.items) == 1


async def test_duplicate_sku_rolls_back(service) -> None:
    svc, _, audit, session = service
    await svc.create_product(Actor(), _create())
    with pytest.raises(SkuTakenError):
        await svc.create_product(Actor(), _create(name="B"))
    assert session.rollbacks == 1 and len(audit.events) == 1


async def test_update_requires_current_version(service) -> None:
    svc, _, _, _ = service
    created = await svc.create_product(Actor(), _create())
    with pytest.raises(ConflictError) as exc:
        await svc.update_product(Actor(), created.id, ProductUpdate(version=7, name="X"))
    assert exc.value.code == "STALE_VERSION"


async def test_delete_only_inactive(service) -> None:
    svc, repo, audit, _ = service
    created = await svc.create_product(Actor(), _create())
    with pytest.raises(ConflictError) as exc:
        await svc.delete_product(Actor(), created.id)
    assert exc.value.code == "PRODUCT_ACTIVE"
    repo.items[created.id].status = ProductStatus.INACTIVE.value
    await svc.delete_product(Actor(), created.id)
    assert not repo.items and audit.events[-1]["action"] == "sample.product_deleted"


async def test_missing_product(service) -> None:
    svc, _, _, _ = service
    with pytest.raises(NotFoundError):
        await svc.get_product(uuid.uuid4())
