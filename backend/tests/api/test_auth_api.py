"""Auth API: login/logout/session lifecycle, CSRF, reset, change password, rate limit."""

import re
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text, update

from app.domains.audit.models import AuditLog
from app.domains.auth.models import PasswordResetToken, UserSession
from tests.conftest import PASSWORD, create_user, login

API = "/api/v1/auth"


async def test_login_success_sets_httponly_cookie_and_returns_permissions(client, db):
    await create_user("alice@example.com", role_codes=("admin",))
    response = await client.post(
        f"{API}/login", json={"email": "ALICE@example.com", "password": PASSWORD}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "alice@example.com"
    assert "users:read" in body["user"]["permissions"]
    assert body["csrf_token"]
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert "password_hash" not in response.text
    audit = (await db.scalars(select(AuditLog).where(AuditLog.action == "auth.login"))).one()
    assert audit.outcome == "success" and audit.request_id == response.headers["x-request-id"]


async def test_login_wrong_password_is_generic_401_and_audited(client, db):
    await create_user("bob@example.com")
    response = await client.post(
        f"{API}/login", json={"email": "bob@example.com", "password": "wrong-password"}
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"
    unknown = await client.post(
        f"{API}/login", json={"email": "nobody@example.com", "password": "wrong-password"}
    )
    assert unknown.json()["error"] == {
        **response.json()["error"],
        "request_id": unknown.json()["error"]["request_id"],
    }
    failures = (await db.scalars(select(AuditLog).where(AuditLog.outcome == "failure"))).all()
    assert {f.metadata_redacted["reason"] for f in failures} == {"bad_password", "unknown_user"}
    assert all(
        "password" not in str(f.metadata_redacted).lower().replace("bad_password", "")
        for f in failures
    )


async def test_login_disabled_user_rejected(client):
    await create_user("disabled@example.com", status="disabled")
    response = await client.post(
        f"{API}/login", json={"email": "disabled@example.com", "password": PASSWORD}
    )
    assert response.status_code == 401


async def test_login_validation_error_contract(client):
    response = await client.post(f"{API}/login", json={"email": "not-an-email"})
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    fields = {d["field"]: d["code"] for d in error["details"]}
    assert fields["password"] == "REQUIRED"
    assert "email" in fields
    assert error["request_id"]


async def test_login_rejects_untrusted_origin(client):
    await create_user("carol@example.com")
    response = await client.post(
        f"{API}/login",
        json={"email": "carol@example.com", "password": PASSWORD},
        headers={"Origin": "https://evil.example"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_ORIGIN_MISMATCH"


async def test_me_requires_session(client):
    response = await client.get(f"{API}/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHENTICATED"


async def test_me_and_csrf_endpoints(client):
    await create_user("dave@example.com")
    csrf = await login(client, "dave@example.com")
    me = await client.get(f"{API}/me")
    assert me.status_code == 200 and me.json()["permissions"] == []
    again = await client.get(f"{API}/csrf")
    assert again.json()["csrf_token"] == csrf


async def test_logout_requires_csrf_then_revokes_session(client):
    await create_user("erin@example.com")
    await login(client, "erin@example.com")
    csrf = client.headers.pop("X-CSRF-Token")
    missing = await client.post(f"{API}/logout")
    assert missing.status_code == 403 and missing.json()["error"]["code"] == "CSRF_INVALID"
    wrong = await client.post(f"{API}/logout", headers={"X-CSRF-Token": "forged"})
    assert wrong.status_code == 403
    session_cookie = client.cookies.get("lsft_session")
    ok = await client.post(f"{API}/logout", headers={"X-CSRF-Token": csrf})
    assert ok.status_code == 204
    # Replaying the old cookie after logout must fail (server-side revocation).
    client.cookies.set("lsft_session", session_cookie)
    assert (await client.get(f"{API}/me")).status_code == 401


async def test_csrf_origin_mismatch_on_authenticated_mutation(client):
    await create_user("frank@example.com")
    await login(client, "frank@example.com")
    response = await client.post(f"{API}/logout", headers={"Origin": "https://evil.example"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_ORIGIN_MISMATCH"


async def test_idle_and_absolute_expiry(client, db):
    user = await create_user("gina@example.com")
    await login(client, "gina@example.com")
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id)
        .values(last_seen_at=datetime.now(UTC) - timedelta(minutes=31))
    )
    await db.commit()
    assert (await client.get(f"{API}/me")).status_code == 401

    await login(client, "gina@example.com")
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await db.commit()
    response = await client.get(f"{API}/me")
    assert response.status_code == 401 and response.json()["error"]["code"] == "SESSION_EXPIRED"


async def test_session_token_stored_hashed(client, db):
    await create_user("hank@example.com")
    await login(client, "hank@example.com")
    token = client.cookies.get("lsft_session")
    stored = (await db.scalars(select(UserSession.token_hash))).all()
    assert token not in stored and len(stored[0]) == 64


async def test_forgot_password_is_generic_and_reset_flow_works(client, outbox, make_client):
    await create_user("ivy@example.com")
    other = make_client()
    await login(other, "ivy@example.com")  # existing session must be revoked by reset

    unknown = await client.post(f"{API}/forgot-password", json={"email": "ghost@example.com"})
    known = await client.post(f"{API}/forgot-password", json={"email": "ivy@example.com"})
    assert unknown.status_code == known.status_code == 204
    assert len(outbox.outbox) == 1
    token = re.search(r"token=([\w-]+)", outbox.outbox[0].body).group(1)

    weak = await client.post(
        f"{API}/reset-password", json={"token": token, "new_password": "short"}
    )
    assert weak.status_code == 422 and weak.json()["error"]["code"] == "WEAK_PASSWORD"

    ok = await client.post(
        f"{API}/reset-password", json={"token": token, "new_password": "Brand-New-Pass-1"}
    )
    assert ok.status_code == 204
    reused = await client.post(
        f"{API}/reset-password", json={"token": token, "new_password": "Another-Pass-22"}
    )
    assert reused.status_code == 400 and reused.json()["error"]["code"] == "INVALID_RESET_TOKEN"

    assert (await other.get(f"{API}/me")).status_code == 401
    await login(client, "ivy@example.com", "Brand-New-Pass-1")


async def test_reset_token_expired(client, outbox, db):
    await create_user("jack@example.com")
    await client.post(f"{API}/forgot-password", json={"email": "jack@example.com"})
    token = re.search(r"token=([\w-]+)", outbox.outbox[0].body).group(1)
    await db.execute(
        update(PasswordResetToken).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await db.commit()
    response = await client.post(
        f"{API}/reset-password", json={"token": token, "new_password": "Brand-New-Pass-1"}
    )
    assert response.status_code == 400


async def test_new_reset_request_invalidates_previous_token(client, outbox):
    await create_user("kim@example.com")
    await client.post(f"{API}/forgot-password", json={"email": "kim@example.com"})
    await client.post(f"{API}/forgot-password", json={"email": "kim@example.com"})
    first, second = (re.search(r"token=([\w-]+)", m.body).group(1) for m in outbox.outbox)
    old = await client.post(
        f"{API}/reset-password", json={"token": first, "new_password": "Brand-New-Pass-1"}
    )
    assert old.status_code == 400
    new = await client.post(
        f"{API}/reset-password", json={"token": second, "new_password": "Brand-New-Pass-1"}
    )
    assert new.status_code == 204


async def test_change_password_rotates_session_and_revokes_others(client, make_client):
    await create_user("leo@example.com")
    other = make_client()
    await login(other, "leo@example.com")
    await login(client, "leo@example.com")
    old_cookie = client.cookies.get("lsft_session")

    wrong = await client.post(
        f"{API}/change-password",
        json={"current_password": "nope-nope-nope", "new_password": "Brand-New-Pass-1"},
    )
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "INVALID_CURRENT_PASSWORD"
    same = await client.post(
        f"{API}/change-password", json={"current_password": PASSWORD, "new_password": PASSWORD}
    )
    assert same.status_code == 400 and same.json()["error"]["code"] == "PASSWORD_REUSED"

    ok = await client.post(
        f"{API}/change-password",
        json={"current_password": PASSWORD, "new_password": "Brand-New-Pass-1"},
    )
    assert ok.status_code == 200
    client.headers["X-CSRF-Token"] = ok.json()["csrf_token"]
    assert client.cookies.get("lsft_session") != old_cookie
    assert (await client.get(f"{API}/me")).status_code == 200
    assert (await other.get(f"{API}/me")).status_code == 401


async def test_login_rate_limited_with_retry_after(client):
    await create_user("max@example.com")
    for _ in range(10):
        await client.post(
            f"{API}/login", json={"email": "max@example.com", "password": "wrong-password"}
        )
    response = await client.post(
        f"{API}/login", json={"email": "max@example.com", "password": PASSWORD}
    )
    assert response.status_code == 429
    assert int(response.headers["retry-after"]) > 0


async def test_disabled_user_existing_session_rejected(client, db):
    user = await create_user("nina@example.com")
    await login(client, "nina@example.com")
    await db.execute(text("UPDATE users SET status = 'disabled' WHERE id = :id"), {"id": user.id})
    await db.commit()
    assert (await client.get(f"{API}/me")).status_code == 401


async def test_trusted_origin_alone_is_not_enough_without_csrf_token(client):
    await create_user("olga@example.com")
    await login(client, "olga@example.com")
    client.headers.pop("X-CSRF-Token")
    response = await client.post(f"{API}/logout", headers={"Origin": "http://testserver.local"})
    assert response.status_code == 403 and response.json()["error"]["code"] == "CSRF_INVALID"
