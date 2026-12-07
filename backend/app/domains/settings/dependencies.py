from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.domains.settings.service import SettingsService


def get_settings_service(db: Annotated[AsyncSession, Depends(get_db)]) -> SettingsService:
    return SettingsService(db)
