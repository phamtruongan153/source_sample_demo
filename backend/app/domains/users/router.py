import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.domains.auth import Principal, require_permission
from app.domains.users.dependencies import get_user_service
from app.domains.users.schemas import UserCreate, UserRead, UserRolesUpdate, UserStatus, UserUpdate
from app.domains.users.service import UserService
from app.shared.pagination import Page, PageParams, page_params
from app.shared.sorting import resolve_sort

router = APIRouter(prefix="/users", tags=["users"])

Service = Annotated[UserService, Depends(get_user_service)]
SORT_FIELDS = {"email", "full_name", "created_at"}


@router.get("", response_model=Page[UserRead])
async def list_users(
    _: Annotated[Principal, Depends(require_permission("users:read"))],
    service: Service,
    page: Annotated[PageParams, Depends(page_params)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    status: UserStatus | None = None,
    sort: Annotated[str | None, Query(max_length=30)] = None,
) -> Page[UserRead]:
    field, descending = resolve_sort(sort, SORT_FIELDS, "-created_at")
    return await service.list_users(
        q=q, status=status, sort=field, descending=descending, page=page
    )


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def create_user(
    data: UserCreate,
    actor: Annotated[Principal, Depends(require_permission("users:create"))],
    service: Service,
) -> UserRead:
    return await service.create_user(actor, data)


@router.get("/{user_id}", response_model=UserRead)
async def get_user(
    user_id: uuid.UUID,
    _: Annotated[Principal, Depends(require_permission("users:read"))],
    service: Service,
) -> UserRead:
    return await service.get_user(user_id)


@router.patch("/{user_id}", response_model=UserRead)
async def update_user(
    user_id: uuid.UUID,
    data: UserUpdate,
    actor: Annotated[Principal, Depends(require_permission("users:update"))],
    service: Service,
) -> UserRead:
    return await service.update_user(actor, user_id, data)


@router.put("/{user_id}/roles", response_model=UserRead)
async def set_user_roles(
    user_id: uuid.UUID,
    data: UserRolesUpdate,
    actor: Annotated[Principal, Depends(require_permission("users:update"))],
    service: Service,
) -> UserRead:
    return await service.set_roles(actor, user_id, data.role_ids)
