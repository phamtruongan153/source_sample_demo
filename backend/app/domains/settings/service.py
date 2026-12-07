from __future__ import annotations

from typing import Any

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, NotFoundError
from app.db.session import transactional
from app.domains.audit import AuditActor, AuditService
from app.domains.settings.models import SystemSetting
from app.domains.settings.registry import SETTINGS
from app.domains.settings.repository import SettingsRepository
from app.domains.settings.schemas import PublicSettings, SettingRead


class InvalidSettingValueError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"
    message = "Giá trị cấu hình không hợp lệ"


class SettingsService:
    def __init__(self, session: AsyncSession, audit: AuditService | None = None) -> None:
        self.session = session
        self.repository = SettingsRepository(session)
        self.audit = audit or AuditService(session)

    async def list_settings(self) -> list[SettingRead]:
        stored = {s.key: s for s in await self.repository.all()}
        return [self._to_read(key, stored.get(key)) for key in SETTINGS]

    async def public_settings(self) -> PublicSettings:
        values = await self._values()
        return PublicSettings.model_validate(
            {k: v for k, v in values.items() if SETTINGS[k].public}
        )

    async def update_setting(self, actor: AuditActor, key: str, value: Any) -> SettingRead:
        definition = SETTINGS.get(key)
        if definition is None:
            raise NotFoundError(code="SETTING_NOT_FOUND")
        try:
            validated = definition.adapter.validate_python(value)
        except ValidationError as exc:
            raise InvalidSettingValueError(
                details=[
                    {"field": "value", "code": e["type"].upper(), "message": e["msg"]}
                    for e in exc.errors()
                ]
            ) from None
        async with transactional(self.session):
            setting = await self.repository.get(key)
            before = setting.value_json if setting else definition.default
            if setting is None:
                setting = SystemSetting(key=key, value_json=validated, updated_by=actor.user_id)
                await self.repository.add(setting)
            else:
                setting.value_json = validated
                setting.updated_by = actor.user_id
            await self.session.flush()
            await self.session.refresh(setting)
            await self.audit.record(
                action="settings.updated",
                resource_type="setting",
                resource_id=key,
                actor=actor,
                metadata={"before": before, "after": validated},
            )
        return self._to_read(key, setting)

    async def _values(self) -> dict[str, Any]:
        stored = {s.key: s.value_json for s in await self.repository.all()}
        return {key: stored.get(key, d.default) for key, d in SETTINGS.items()}

    @staticmethod
    def _to_read(key: str, setting: SystemSetting | None) -> SettingRead:
        definition = SETTINGS[key]
        return SettingRead(
            key=key,
            value=setting.value_json if setting else definition.default,
            default=definition.default,
            description=definition.description,
            is_default=setting is None,
            updated_at=setting.updated_at if setting else None,
            updated_by=setting.updated_by if setting else None,
        )
