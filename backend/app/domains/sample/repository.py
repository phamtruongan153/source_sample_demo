from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.sample.models import Product

SORTABLE = {
    "sku": Product.sku,
    "name": Product.name,
    "created_at": Product.created_at,
    "price": Product.price,
}


class ProductRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, product_id: uuid.UUID) -> Product | None:
        return await self.session.get(Product, product_id)

    async def get_by_sku(self, sku: str) -> Product | None:
        return await self.session.scalar(select(Product).where(Product.sku == sku))

    async def add(self, product: Product) -> Product:
        self.session.add(product)
        await self.session.flush()
        return product

    async def delete(self, product: Product) -> None:
        await self.session.delete(product)
        await self.session.flush()

    async def search(
        self,
        *,
        q: str | None,
        status: str | None,
        sort: str,
        descending: bool,
        offset: int,
        limit: int,
    ) -> tuple[Sequence[Product], int]:
        query = select(Product)
        if q:
            pattern = f"%{q}%"
            query = query.where(or_(Product.sku.ilike(pattern), Product.name.ilike(pattern)))
        if status:
            query = query.where(Product.status == status)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        column = SORTABLE[sort]
        order = column.desc() if descending else column.asc()
        rows = await self.session.scalars(
            query.order_by(order, Product.id).offset(offset).limit(limit)
        )
        return rows.all(), int(total or 0)
