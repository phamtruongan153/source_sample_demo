from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.settings.models import SystemSetting


class SettingsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> Sequence[SystemSetting]:
        return (await self.session.scalars(select(SystemSetting))).all()

    async def get(self, key: str) -> SystemSetting | None:
        return await self.session.get(SystemSetting, key)

    async def add(self, setting: SystemSetting) -> None:
        self.session.add(setting)
        await self.session.flush()
