"""Typed runtime configuration.

This is the ONLY module allowed to read environment variables. Everything else
receives a `Settings` instance (via `get_settings()` or dependency injection).
"""

from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

AppEnv = Literal["local", "test", "development", "staging", "production"]

# Values that must never reach a deployed environment.
_PLACEHOLDERS = {"", "CHANGE_ME", "changeme", "secret", "password"}
_DEPLOYED_ENVS = {"staging", "production"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    app_name: str = "liftsoft-project"
    app_env: AppEnv = "local"
    app_base_url: str = "http://localhost:8080"

    database_url: SecretStr
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=5, ge=0, le=50)

    session_secret: SecretStr
    session_cookie_name: str = "lsft_session"
    session_idle_minutes: int = Field(default=30, ge=5, le=24 * 60)
    session_max_hours: int = Field(default=12, ge=1, le=24 * 7)
    cookie_secure: bool = True

    password_min_length: int = Field(default=10, ge=8, le=128)
    password_reset_minutes: int = Field(default=15, ge=5, le=120)

    login_rate_limit: int = Field(default=10, ge=1)
    login_rate_window_seconds: int = Field(default=300, ge=1)
    reset_rate_limit: int = Field(default=5, ge=1)
    reset_rate_window_seconds: int = Field(default=900, ge=1)

    log_level: str = "INFO"
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)
    max_request_bytes: int = Field(default=1_048_576, ge=1024)
    docs_enabled: bool | None = None

    # One-shot runtime secret for `app.cli bootstrap-admin`; never stored or logged.
    bootstrap_admin_password: SecretStr | None = None

    mail_provider: Literal["console", "smtp", "memory"] = "console"
    mail_from: str = "no-reply@example.com"
    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_use_tls: bool = False

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_origins(cls, value: object) -> object:
        # Accept JSON list ("[...]") or comma separated string from env.
        if isinstance(value, str):
            raw = value.strip()
            if raw.startswith("["):
                import json

                return json.loads(raw)
            return [item.strip() for item in raw.split(",") if item.strip()]
        return value

    @model_validator(mode="after")
    def _fail_fast_on_insecure_deploy(self) -> Settings:
        if self.app_env in _DEPLOYED_ENVS:
            problems: list[str] = []
            if self.session_secret.get_secret_value() in _PLACEHOLDERS:
                problems.append("SESSION_SECRET is a placeholder")
            if len(self.session_secret.get_secret_value()) < 32:
                problems.append("SESSION_SECRET must be at least 32 characters")
            if "CHANGE_ME" in self.database_url.get_secret_value():
                problems.append("DATABASE_URL contains a placeholder")
            if not self.cookie_secure:
                problems.append("COOKIE_SECURE must be true")
            if not self.app_base_url.startswith("https://"):
                problems.append("APP_BASE_URL must use https")
            if self.mail_provider in {"console", "memory"}:
                problems.append("MAIL_PROVIDER must be a real provider")
            if self.mail_provider == "smtp" and self.smtp_host == "mailpit":
                problems.append("SMTP_HOST points to the local Mailpit sandbox")
            if problems:
                raise ValueError("Insecure configuration: " + "; ".join(problems))
        return self

    @property
    def is_local_like(self) -> bool:
        return self.app_env in {"local", "test"}

    @property
    def api_docs_enabled(self) -> bool:
        if self.docs_enabled is not None:
            return self.docs_enabled
        return self.app_env in {"local", "test", "development"}

    @property
    def allowed_origins(self) -> set[str]:
        """Origins accepted for state-changing requests (CSRF Origin check)."""
        parts = urlsplit(self.app_base_url)
        origins = {f"{parts.scheme}://{parts.netloc}"}
        origins.update(o.rstrip("/") for o in self.cors_origins)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()  # values come from the environment
