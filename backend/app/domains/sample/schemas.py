import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.shared.schemas import DecimalString, ORMReadModel

Sku = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_upper=True,
        min_length=2,
        max_length=64,
        pattern=r"^[A-Za-z0-9._-]+$",
    ),
]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Price = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]


class ProductStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class ProductRead(ORMReadModel):
    id: uuid.UUID
    sku: str
    name: str
    description: str | None
    status: ProductStatus
    price: DecimalString
    version: int
    created_at: datetime
    updated_at: datetime


class ProductCreate(BaseModel):
    sku: Sku
    name: Name
    description: Annotated[str | None, Field(max_length=2000)] = None
    status: ProductStatus = ProductStatus.ACTIVE
    price: Price


class ProductUpdate(BaseModel):
    """Partial update; `version` is required for optimistic concurrency control."""

    version: Annotated[int, Field(ge=1)]
    sku: Sku | None = None
    name: Name | None = None
    description: Annotated[str | None, Field(max_length=2000)] = None
    status: ProductStatus | None = None
    price: Price | None = None
