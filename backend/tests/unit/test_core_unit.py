"""Pure unit tests for core primitives: config, security, redaction, sorting, rate limit."""

import json
import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.core.logging import JsonFormatter, redact
from app.core.rate_limit import InMemoryRateLimiter
from app.core.security import (
    csrf_token_for,
    hash_password,
    hash_token,
    password_policy_violations,
    verify_password,
)
from app.domains.audit import redact_metadata
from app.shared.pagination import parse_sort

BASE = {"database_url": "postgresql+asyncpg://u:p@db/app", "session_secret": "x" * 40}


def test_settings_fail_fast_in_production_with_insecure_values() -> None:
    with pytest.raises(ValidationError) as exc:
        Settings(
            **{**BASE, "session_secret": "CHANGE_ME"}, app_env="production", cookie_secure=False
        )
    message = str(exc.value)
    assert "SESSION_SECRET" in message and "COOKIE_SECURE" in message and "https" in message


def test_settings_accept_secure_production() -> None:
    settings = Settings(
        **BASE,
        app_env="production",
        app_base_url="https://app.example.com",
        mail_provider="smtp",
        smtp_host="smtp.example.com",
        cookie_secure=True,
    )
    assert not settings.api_docs_enabled
    assert settings.allowed_origins == {"https://app.example.com"}


def test_settings_require_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings(session_secret="x" * 40)  # type: ignore[call-arg]


def test_cors_origins_parsing() -> None:
    assert Settings(**BASE, cors_origins="https://a.com, https://b.com").cors_origins == [
        "https://a.com",
        "https://b.com",
    ]
    assert Settings(**BASE, cors_origins='["https://c.com"]').cors_origins == ["https://c.com"]


def test_password_hash_roundtrip_uses_argon2id() -> None:
    hashed = hash_password("Correct-Horse-42")
    assert hashed.startswith("$argon2id$")
    assert verify_password(hashed, "Correct-Horse-42")
    assert not verify_password(hashed, "wrong")
    assert not verify_password("not-a-hash", "x")


def test_password_policy() -> None:
    assert password_policy_violations("short", 10) == ["PASSWORD_TOO_SHORT"]
    assert "PASSWORD_TOO_COMMON" in password_policy_violations("password123", 10)
    assert password_policy_violations("Correct-Horse-42", 10) == []


def test_token_hash_and_csrf_are_deterministic_and_secret_bound() -> None:
    assert hash_token("abc") == hash_token("abc") != hash_token("abd")
    assert csrf_token_for("tok", "s1") == csrf_token_for("tok", "s1")
    assert csrf_token_for("tok", "s1") != csrf_token_for("tok", "s2")


def test_log_redaction() -> None:
    payload = {
        "password": "p",
        "nested": {"session_token": "t", "ok": "user a@b.com"},
        "list": [{"api_key": 1}],
    }
    assert redact(payload) == {
        "password": "[REDACTED]",
        "nested": {"session_token": "[REDACTED]", "ok": "user [EMAIL]"},
        "list": [{"api_key": "[REDACTED]"}],
    }


def test_json_formatter_emits_required_fields() -> None:
    record = logging.LogRecord("x", logging.INFO, __file__, 1, "hello", (), None)
    record.status = 200
    record.authorization = "Bearer abc"
    data = json.loads(JsonFormatter("svc", "test").format(record))
    assert {"timestamp", "severity", "service", "environment", "request_id"} <= data.keys()
    assert data["status"] == 200 and data["authorization"] == "[REDACTED]"


def test_audit_metadata_redaction_keeps_business_fields() -> None:
    assert redact_metadata({"email": "a@b.com", "new_password": "x", "token_hash": "y"}) == {
        "email": "a@b.com",
        "new_password": "[REDACTED]",
        "token_hash": "[REDACTED]",
    }


def test_parse_sort_whitelist() -> None:
    assert parse_sort("-price", {"price"}, "price") == ("price", True)
    assert parse_sort(None, {"name"}, "name") == ("name", False)
    with pytest.raises(ValueError):
        parse_sort("password_hash", {"name"}, "name")


async def test_rate_limiter_window() -> None:
    limiter = InMemoryRateLimiter()
    assert await limiter.hit("k", 2, 60) is None
    assert await limiter.hit("k", 2, 60) is None
    retry = await limiter.hit("k", 2, 60)
    assert retry is not None and 0 < retry <= 60
    await limiter.reset("k")
    assert await limiter.hit("k", 2, 60) is None


def test_settings_reject_local_mail_sandbox_in_production() -> None:
    with pytest.raises(ValidationError) as exc:
        Settings(
            **BASE,
            app_env="production",
            app_base_url="https://app.example.com",
            cookie_secure=True,
            mail_provider="smtp",
            smtp_host="mailpit",
        )
    assert "Mailpit" in str(exc.value)
