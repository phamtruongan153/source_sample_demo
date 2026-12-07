import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class SettingRead(BaseModel):
    key: str
    value: Any
    default: Any
    description: str
    is_default: bool
    updated_at: datetime | None
    updated_by: uuid.UUID | None


class SettingUpdate(BaseModel):
    value: Any


class PublicSettings(BaseModel):
    display_name: str
    default_timezone: str
    default_locale: str
