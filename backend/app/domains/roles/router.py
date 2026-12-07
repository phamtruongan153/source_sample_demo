import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.domains.auth import Principal, require_permission
from app.domains.roles.dependencies import get_role_service
from app.domains.roles.schemas import (
    PermissionRead,
    RoleCreate,
    RolePermissionsUpdate,
    RoleRead,
    RoleUpdate,
)
from app.domains.roles.service import RoleService
from app.shared.pagination import Page, PageParams, page_params

router = APIRouter(tags=["roles"])

Reader = Annotated[Principal, Depends(require_permission("roles:read"))]
Manager = Annotated[Principal, Depends(require_permission("roles:manage"))]
Service = Annotated[RoleService, Depends(get_role_service)]


@router.get("/permissions", response_model=list[PermissionRead])
async def list_permissions(_: Reader, service: Service) -> list[PermissionRead]:
    return await service.list_permissions()


@router.get("/roles", response_model=Page[RoleRead])
async def list_roles(
    _: Reader,
    service: Service,
    page: Annotated[PageParams, Depends(page_params)],
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> Page[RoleRead]:
    return await service.list_roles(q, page)


@router.post("/roles", response_model=RoleRead, status_code=status.HTTP_201_CREATED)
async def create_role(data: RoleCreate, actor: Manager, service: Service) -> RoleRead:
    return await service.create_role(actor, data)


@router.get("/roles/{role_id}", response_model=RoleRead)
async def get_role(role_id: uuid.UUID, _: Reader, service: Service) -> RoleRead:
    return await service.get_role(role_id)


@router.patch("/roles/{role_id}", response_model=RoleRead)
async def update_role(
    role_id: uuid.UUID, data: RoleUpdate, actor: Manager, service: Service
) -> RoleRead:
    return await service.update_role(actor, role_id, data)


@router.put("/roles/{role_id}/permissions", response_model=RoleRead)
async def set_role_permissions(
    role_id: uuid.UUID, data: RolePermissionsUpdate, actor: Manager, service: Service
) -> RoleRead:
    return await service.set_permissions(actor, role_id, data.permission_codes)


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_role(role_id: uuid.UUID, actor: Manager, service: Service) -> None:
    await service.delete_role(actor, role_id)
