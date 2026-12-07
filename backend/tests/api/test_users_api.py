"""Users API: CRUD, validation, RBAC, privilege escalation, last-admin guard, audit."""

from sqlalchemy import select

from app.domains.audit.models import AuditLog
from tests.conftest import PASSWORD, create_user, login

API = "/api/v1/users"


async def _role_id(client, code):
    roles = (await client.get("/api/v1/roles", params={"q": code})).json()["data"]
    return next(r["id"] for r in roles if r["code"] == code)


async def test_create_list_get_update_user(client, admin, db):
    created = await client.post(
        API,
        json={
            "email": "New.User@Example.com",
            "full_name": "New User",
            "password": "Good-Password-1",
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["email"] == "new.user@example.com" and body["status"] == "active"
    assert "password" not in created.text and "hash" not in created.text

    listing = await client.get(API, params={"q": "new.user", "page_size": 5})
    assert listing.json()["pagination"] == {"page": 1, "page_size": 5, "total": 1}

    detail = await client.get(f"{API}/{body['id']}")
    assert detail.json()["full_name"] == "New User"

    updated = await client.patch(f"{API}/{body['id']}", json={"full_name": "Renamed"})
    assert updated.json()["full_name"] == "Renamed"

    actions = (
        await db.scalars(select(AuditLog.action).where(AuditLog.resource_id == body["id"]))
    ).all()
    assert {"user.created", "user.updated"} <= set(actions)
    created_log = (
        await db.scalars(select(AuditLog).where(AuditLog.action == "user.created"))
    ).one()
    assert created_log.actor_id == admin.id


async def test_duplicate_email_conflict(client, admin):
    payload = {"email": "dup@example.com", "full_name": "Dup", "password": "Good-Password-1"}
    assert (await client.post(API, json=payload)).status_code == 201
    response = await client.post(API, json={**payload, "email": "DUP@example.com"})
    assert response.status_code == 409 and response.json()["error"]["code"] == "EMAIL_TAKEN"


async def test_invalid_fields_and_weak_password(client, admin):
    invalid = await client.post(API, json={"email": "bad", "full_name": "", "password": "x"})
    assert invalid.status_code == 422
    weak = await client.post(
        API, json={"email": "w@example.com", "full_name": "W", "password": "password123"}
    )
    assert weak.status_code == 422 and weak.json()["error"]["code"] == "WEAK_PASSWORD"


async def test_invalid_sort_rejected(client, admin):
    response = await client.get(API, params={"sort": "password_hash"})
    assert (
        response.status_code == 422
        and response.json()["error"]["details"][0]["code"] == "INVALID_SORT"
    )


async def test_page_size_limit(client, admin):
    assert (await client.get(API, params={"page_size": 101})).status_code == 422


async def test_requires_permissions(client, make_client):
    await create_user("plain@example.com")
    await login(client, "plain@example.com")
    assert (await client.get(API)).status_code == 403
    anonymous = make_client()
    assert (await anonymous.get(API)).status_code == 401


async def test_role_assignment_cannot_escalate_privileges(client):
    await create_user(
        "manager@example.com", permissions=("users:read", "users:update", "roles:read")
    )
    subject = await create_user("subject@example.com")
    await login(client, "manager@example.com")
    admin_role = await _role_id(client, "admin")
    response = await client.put(f"{API}/{subject.id}/roles", json={"role_ids": [admin_role]})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "PRIVILEGE_ESCALATION"


async def test_set_roles_and_audit_before_after(client, admin, db):
    subject = await create_user("member@example.com")
    admin_role = await _role_id(client, "admin")
    response = await client.put(f"{API}/{subject.id}/roles", json={"role_ids": [admin_role]})
    assert response.status_code == 200
    assert [r["code"] for r in response.json()["roles"]] == ["admin"]
    log = (await db.scalars(select(AuditLog).where(AuditLog.action == "user.roles_updated"))).one()
    assert log.metadata_redacted == {"before": [], "after": ["admin"]}


async def test_unknown_role_rejected(client, admin):
    subject = await create_user("member2@example.com")
    response = await client.put(
        f"{API}/{subject.id}/roles", json={"role_ids": ["00000000-0000-0000-0000-000000000000"]}
    )
    assert response.status_code == 400 and response.json()["error"]["code"] == "UNKNOWN_ROLE"


async def test_last_admin_guard(client, admin):
    response = await client.put(f"{API}/{admin.id}/roles", json={"role_ids": []})
    assert response.status_code == 409 and response.json()["error"]["code"] == "LAST_ADMIN"
    second = await create_user("admin2@example.com", role_codes=("admin",))
    # With a second active admin, removal is allowed.
    ok = await client.put(f"{API}/{second.id}/roles", json={"role_ids": []})
    assert ok.status_code == 200


async def test_cannot_disable_self(client, admin):
    response = await client.patch(f"{API}/{admin.id}", json={"status": "disabled"})
    assert response.status_code == 409 and response.json()["error"]["code"] == "CANNOT_DISABLE_SELF"


async def test_disable_requires_users_disable_permission(client):
    await create_user("editor@example.com", permissions=("users:read", "users:update"))
    subject = await create_user("victim@example.com")
    await login(client, "editor@example.com")
    response = await client.patch(f"{API}/{subject.id}", json={"status": "disabled"})
    assert response.status_code == 403


async def test_disable_user_revokes_sessions(client, admin, make_client):
    subject = await create_user("leaver@example.com")
    subject_client = make_client()
    await login(subject_client, subject.email)
    assert (await subject_client.get("/api/v1/auth/me")).status_code == 200
    response = await client.patch(f"{API}/{subject.id}", json={"status": "disabled"})
    assert response.status_code == 200 and response.json()["status"] == "disabled"
    assert (await subject_client.get("/api/v1/auth/me")).status_code == 401
    relogin = await subject_client.post(
        "/api/v1/auth/login", json={"email": subject.email, "password": PASSWORD}
    )
    assert relogin.status_code == 401


async def test_user_not_found(client, admin):
    response = await client.get(f"{API}/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404 and response.json()["error"]["code"] == "USER_NOT_FOUND"
