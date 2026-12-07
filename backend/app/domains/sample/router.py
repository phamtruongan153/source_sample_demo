import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.domains.auth import Principal, require_permission
from app.domains.sample.dependencies import get_product_service
from app.domains.sample.schemas import ProductCreate, ProductRead, ProductStatus, ProductUpdate
from app.domains.sample.service import ProductService
from app.shared.pagination import Page, PageParams, page_params
from app.shared.sorting import resolve_sort

router = APIRouter(prefix="/sample/products", tags=["sample"])

Service = Annotated[ProductService, Depends(get_product_service)]
SORT_FIELDS = {"sku", "name", "created_at", "price"}


@router.get("", response_model=Page[ProductRead])
async def list_products(
    _: Annotated[Principal, Depends(require_permission("sample:read"))],
    service: Service,
    page: Annotated[PageParams, Depends(page_params)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    status: ProductStatus | None = None,
    sort: Annotated[str | None, Query(max_length=30)] = None,
) -> Page[ProductRead]:
    field, descending = resolve_sort(sort, SORT_FIELDS, "-created_at")
    return await service.list_products(
        q=q, status=status, sort=field, descending=descending, page=page
    )


@router.get("/{product_id}", response_model=ProductRead)
async def get_product(
    product_id: uuid.UUID,
    _: Annotated[Principal, Depends(require_permission("sample:read"))],
    service: Service,
) -> ProductRead:
    return await service.get_product(product_id)


@router.post("", response_model=ProductRead, status_code=status.HTTP_201_CREATED)
async def create_product(
    data: ProductCreate,
    actor: Annotated[Principal, Depends(require_permission("sample:create"))],
    service: Service,
) -> ProductRead:
    return await service.create_product(actor, data)


@router.patch("/{product_id}", response_model=ProductRead)
async def update_product(
    product_id: uuid.UUID,
    data: ProductUpdate,
    actor: Annotated[Principal, Depends(require_permission("sample:update"))],
    service: Service,
) -> ProductRead:
    return await service.update_product(actor, product_id, data)


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(
    product_id: uuid.UUID,
    actor: Annotated[Principal, Depends(require_permission("sample:delete"))],
    service: Service,
) -> None:
    await service.delete_product(actor, product_id)
