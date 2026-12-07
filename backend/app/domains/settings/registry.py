"""Allowlist of editable runtime settings with typed validation.

Never add secrets, connection strings or credentials here: those belong to
environment variables / Secret Manager (see docs/configuration.md).
"""

from dataclasses import dataclass
from typing import Annotated, Any, Literal
from zoneinfo import available_timezones

from pydantic import AfterValidator, StringConstraints, TypeAdapter

from app.core.project import DEFAULT_LOCALE, DEFAULT_TIMEZONE, PROJECT_DISPLAY_NAME


def _iana_timezone(value: str) -> str:
    if value not in available_timezones():
        raise ValueError("Unknown IANA timezone")
    return value


@dataclass(frozen=True)
class SettingDefinition:
    adapter: TypeAdapter[Any]
    default: Any
    description: str
    public: bool  # exposed without authentication (e.g. login page branding)


SETTINGS: dict[str, SettingDefinition] = {
    "display_name": SettingDefinition(
        TypeAdapter(
            Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
        ),
        PROJECT_DISPLAY_NAME,
        "Tên hiển thị của ứng dụng",
        public=True,
    ),
    "default_timezone": SettingDefinition(
        TypeAdapter(Annotated[str, AfterValidator(_iana_timezone)]),
        DEFAULT_TIMEZONE,
        "Múi giờ mặc định khi hiển thị thời gian (IANA)",
        public=True,
    ),
    "default_locale": SettingDefinition(
        TypeAdapter(Literal["vi", "en"]),
        DEFAULT_LOCALE,
        "Ngôn ngữ mặc định của giao diện",
        public=True,
    ),
}
