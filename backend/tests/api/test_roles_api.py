"""Roles & permissions API: CRUD, system role protection, in-use conflict, escalation."""

from sqlalchemy import select

from app.domains.audit.models import AuditLog
from tests.conftest import create_user, login

API = "/api/v1/roles"


async def test_permission_catalogue(client, admin):
    response = await client.get("/api/v1/permissions")
    codes = [p["code"] for p in response.json()]
    assert "users:read" in codes and "sample:delete" in codes and codes == sorted(codes)


async def test_role_crud_flow(client, admin, db):
    created = await client.post(
        API, json={"code": "Support", "name": "Support", "permission_codes": ["users:read"]}
    )
    assert created.status_code == 201, created.text
    role = created.json()
    assert role["code"] == "support" and role["permission_codes"] == ["users:read"]

    dup = await client.post(API, json={"code": "support", "name": "Again"})
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "ROLE_CODE_TAKEN"

    renamed = await client.patch(f"{API}/{role['id']}", json={"name": "Customer support"})
    assert renamed.json()["name"] == "Customer support"

    perms = await client.put(
        f"{API}/{role['id']}/permissions", json={"permission_codes": ["users:read", "audit:read"]}
    )
    assert perms.json()["permission_codes"] == ["audit:read", "users:read"]

    assert (await client.delete(f"{API}/{role['id']}")).status_code == 204
    assert (await client.get(f"{API}/{role['id']}")).status_code == 404

    log = (
        await db.scalars(select(AuditLog).where(AuditLog.action == "role.permissions_updated"))
    ).one()
    assert log.metadata_redacted == {
        "before": ["users:read"],
        "after": ["audit:read", "users:read"],
    }


async def test_unknown_permission_rejected(client, admin):
    response = await client.post(
        API, json={"code": "x1", "name": "X", "permission_codes": ["users:fly"]}
    )
    assert response.status_code == 422 and response.json()["error"]["code"] == "UNKNOWN_PERMISSION"


async def test_system_role_is_read_only(client, admin):
    roles = (await client.get(API)).json()["data"]
    system = next(r for r in roles if r["is_system"])
    for response in (
        await client.patch(f"{API}/{system['id']}", json={"name": "Hacked"}),
        await client.put(f"{API}/{system['id']}/permissions", json={"permission_codes": []}),
        await client.delete(f"{API}/{system['id']}"),
    ):
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "SYSTEM_ROLE_PROTECTED"


async def test_role_in_use_cannot_be_deleted(client, admin):
    role = (await client.post(API, json={"code": "inuse", "name": "In use"})).json()
    user = await create_user("holder@example.com")
    await client.put(f"/api/v1/users/{user.id}/roles", json={"role_ids": [role["id"]]})
    response = await client.delete(f"{API}/{role['id']}")
    assert response.status_code == 409 and response.json()["error"]["code"] == "ROLE_IN_USE"


async def test_cannot_grant_permissions_actor_lacks(client):
    await create_user("lead@example.com", permissions=("roles:read", "roles:manage"))
    await login(client, "lead@example.com")
    response = await client.post(
        API, json={"code": "boss", "name": "Boss", "permission_codes": ["audit:read"]}
    )
    assert (
        response.status_code == 403 and response.json()["error"]["code"] == "PRIVILEGE_ESCALATION"
    )


async def test_permission_changes_take_effect_immediately(client, admin, make_client):
    role = (await client.post(API, json={"code": "reader", "name": "Reader"})).json()
    user = await create_user("reader@example.com")
    await client.put(f"/api/v1/users/{user.id}/roles", json={"role_ids": [role["id"]]})
    reader = make_client()
    await login(reader, user.email)
    assert (await reader.get("/api/v1/audit-logs")).status_code == 403
    await client.put(f"{API}/{role['id']}/permissions", json={"permission_codes": ["audit:read"]})
    assert (await reader.get("/api/v1/audit-logs")).status_code == 200


async def test_unauthorized_access(client, make_client):
    assert (await make_client().get(API)).status_code == 401
    await create_user("nobody@example.com")
    await login(client, "nobody@example.com")
    assert (await client.get(API)).status_code == 403
    assert (await client.post(API, json={"code": "x2", "name": "X"})).status_code == 403
