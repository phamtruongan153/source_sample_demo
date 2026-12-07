"""Sample product business rules (reference implementation for new domains).

- SKU is unique (normalised upper-case) — enforced by a DB constraint, mapped to 409;
- price is a non-negative decimal (never float);
- updates require the current `version` (optimistic locking, 409 on mismatch);
- only inactive products can be deleted (409 PRODUCT_ACTIVE otherwise);
- every mutation writes an audit event in the same transaction.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.exceptions import ConflictError, NotFoundError
from app.db.session import transactional
from app.domains.audit import AuditActor, AuditService
from app.domains.sample.models import Product
from app.domains.sample.repository import ProductRepository
from app.domains.sample.schemas import ProductCreate, ProductRead, ProductStatus, ProductUpdate
from app.shared.pagination import Page, PageParams, PaginationMeta


class SkuTakenError(ConflictError):
    code = "SKU_TAKEN"
    message = "Mã SKU đã tồn tại"

    def __init__(self) -> None:
        super().__init__(details=[{"field": "sku", "code": "SKU_TAKEN"}])


def _snapshot(product: Product) -> dict[str, Any]:
    return {
        "sku": product.sku,
        "name": product.name,
        "status": product.status,
        "price": format(product.price, "f"),
    }


class ProductService:
    def __init__(
        self,
        session: AsyncSession,
        audit: AuditService | None = None,
        repository: ProductRepository | None = None,
    ) -> None:
        self.session = session
        self.repository = repository or ProductRepository(session)
        self.audit = audit or AuditService(session)

    async def list_products(
        self,
        *,
        q: str | None,
        status: ProductStatus | None,
        sort: str,
        descending: bool,
        page: PageParams,
    ) -> Page[ProductRead]:
        rows, total = await self.repository.search(
            q=q,
            status=status.value if status else None,
            sort=sort,
            descending=descending,
            offset=page.offset,
            limit=page.page_size,
        )
        return Page(
            data=[ProductRead.model_validate(p) for p in rows],
            pagination=PaginationMeta(page=page.page, page_size=page.page_size, total=total),
        )

    async def get_product(self, product_id: uuid.UUID) -> ProductRead:
        return ProductRead.model_validate(await self._get_or_404(product_id))

    async def create_product(self, actor: AuditActor, data: ProductCreate) -> ProductRead:
        async with transactional(self.session):
            if await self.repository.get_by_sku(data.sku):
                raise SkuTakenError
            product = Product(**data.model_dump())
            try:
                await self.repository.add(product)
            except IntegrityError:
                raise SkuTakenError from None
            await self.audit.record(
                action="sample.product_created",
                resource_type="product",
                resource_id=product.id,
                actor=actor,
                metadata={"after": _snapshot(product)},
            )
        return ProductRead.model_validate(product)

    async def update_product(
        self, actor: AuditActor, product_id: uuid.UUID, data: ProductUpdate
    ) -> ProductRead:
        async with transactional(self.session):
            product = await self._get_or_404(product_id)
            if product.version != data.version:
                raise ConflictError(
                    "Sản phẩm đã được người khác cập nhật, vui lòng tải lại", code="STALE_VERSION"
                )
            changes = data.model_dump(exclude_unset=True, exclude={"version"})
            if changes.get("sku") and changes["sku"] != product.sku:
                if await self.repository.get_by_sku(changes["sku"]):
                    raise SkuTakenError
            before = _snapshot(product)
            for field, value in changes.items():
                setattr(product, field, value)
            try:
                await self.session.flush()
            except IntegrityError:
                raise SkuTakenError from None
            except StaleDataError:
                raise ConflictError(
                    "Sản phẩm đã được người khác cập nhật, vui lòng tải lại", code="STALE_VERSION"
                ) from None
            await self.audit.record(
                action="sample.product_updated",
                resource_type="product",
                resource_id=product.id,
                actor=actor,
                metadata={"before": before, "after": _snapshot(product)},
            )
            await self.session.refresh(product)
        return ProductRead.model_validate(product)

    async def delete_product(self, actor: AuditActor, product_id: uuid.UUID) -> None:
        async with transactional(self.session):
            product = await self._get_or_404(product_id)
            if product.status == ProductStatus.ACTIVE:
                raise ConflictError(
                    "Chỉ xóa được sản phẩm đã ngừng kinh doanh", code="PRODUCT_ACTIVE"
                )
            await self.audit.record(
                action="sample.product_deleted",
                resource_type="product",
                resource_id=product.id,
                actor=actor,
                metadata={"before": _snapshot(product)},
            )
            await self.repository.delete(product)

    async def _get_or_404(self, product_id: uuid.UUID) -> Product:
        product = await self.repository.get(product_id)
        if product is None:
            raise NotFoundError(code="PRODUCT_NOT_FOUND")
        return product
