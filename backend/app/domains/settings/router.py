from typing import Annotated

from fastapi import APIRouter, Depends, Path

from app.domains.auth import Principal, require_permission
from app.domains.settings.dependencies import get_settings_service
from app.domains.settings.schemas import PublicSettings, SettingRead, SettingUpdate
from app.domains.settings.service import SettingsService

router = APIRouter(prefix="/settings", tags=["settings"])

Service = Annotated[SettingsService, Depends(get_settings_service)]


@router.get("/public", response_model=PublicSettings)
async def get_public_settings(service: Service) -> PublicSettings:
    """Non-sensitive branding/locale values needed before login."""
    return await service.public_settings()


@router.get("", response_model=list[SettingRead])
async def list_settings(
    _: Annotated[Principal, Depends(require_permission("settings:read"))], service: Service
) -> list[SettingRead]:
    return await service.list_settings()


@router.patch("/{key}", response_model=SettingRead)
async def update_setting(
    key: Annotated[str, Path(max_length=100)],
    data: SettingUpdate,
    actor: Annotated[Principal, Depends(require_permission("settings:update"))],
    service: Service,
) -> SettingRead:
    return await service.update_setting(actor, key, data.value)
