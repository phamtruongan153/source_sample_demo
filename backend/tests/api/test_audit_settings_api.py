"""Audit log read API and system settings API."""

from app.core.project import DEFAULT_LOCALE, DEFAULT_TIMEZONE
from tests.conftest import create_user, login

# Differs from any sensible project default so "before" != "after".
NEW_TZ = "Etc/GMT-3" if DEFAULT_TIMEZONE != "Etc/GMT-3" else "UTC"


async def test_audit_list_filters_and_detail(client, admin):
    await client.post("/api/v1/roles", json={"code": "aud", "name": "Aud"})
    listing = await client.get("/api/v1/audit-logs", params={"action": "role.created"})
    body = listing.json()
    assert body["pagination"]["total"] == 1
    entry = body["data"][0]
    assert entry["actor_id"] == str(admin.id) and entry["actor_email"] == admin.email
    assert entry["request_id"] and entry["outcome"] == "success"
    detail = await client.get(f"/api/v1/audit-logs/{entry['id']}")
    assert detail.json() == entry

    by_actor = await client.get(
        "/api/v1/audit-logs", params={"actor_id": str(admin.id), "page_size": 100}
    )
    assert {e["action"] for e in by_actor.json()["data"]} >= {"auth.login", "role.created"}
    ordered = [e["occurred_at"] for e in by_actor.json()["data"]]
    assert ordered == sorted(ordered, reverse=True)


async def test_audit_is_read_only_and_guarded(client, admin, make_client):
    listing = (await client.get("/api/v1/audit-logs")).json()["data"]
    entry_id = listing[0]["id"]
    assert (await client.delete(f"/api/v1/audit-logs/{entry_id}")).status_code == 405
    assert (await client.patch(f"/api/v1/audit-logs/{entry_id}", json={})).status_code == 405
    await create_user("peek@example.com")
    other = make_client()
    await login(other, "peek@example.com")
    assert (await other.get("/api/v1/audit-logs")).status_code == 403


async def test_settings_read_update_and_validation(client, admin):
    settings = (await client.get("/api/v1/settings")).json()
    assert {s["key"] for s in settings} == {"display_name", "default_timezone", "default_locale"}

    ok = await client.patch("/api/v1/settings/default_timezone", json={"value": NEW_TZ})
    assert ok.status_code == 200 and ok.json()["value"] == NEW_TZ and not ok.json()["is_default"]

    bad_tz = await client.patch("/api/v1/settings/default_timezone", json={"value": "Mars/Base"})
    assert bad_tz.status_code == 422
    bad_locale = await client.patch("/api/v1/settings/default_locale", json={"value": "fr"})
    assert bad_locale.status_code == 422
    unknown = await client.patch("/api/v1/settings/database_url", json={"value": "postgres://x"})
    assert unknown.status_code == 404 and unknown.json()["error"]["code"] == "SETTING_NOT_FOUND"

    public = await client.get("/api/v1/settings/public")
    assert public.json()["default_timezone"] == NEW_TZ

    audit = await client.get("/api/v1/audit-logs", params={"action": "settings.updated"})
    entry = audit.json()["data"][0]
    assert entry["metadata_redacted"] == {"before": DEFAULT_TIMEZONE, "after": NEW_TZ}


async def test_public_settings_without_session(make_client):
    response = await make_client().get("/api/v1/settings/public")
    assert response.status_code == 200 and response.json()["default_locale"] == DEFAULT_LOCALE


async def test_settings_permissions(client):
    await create_user("ro@example.com", permissions=("settings:read",))
    await login(client, "ro@example.com")
    assert (await client.get("/api/v1/settings")).status_code == 200
    denied = await client.patch("/api/v1/settings/display_name", json={"value": "X"})
    assert denied.status_code == 403
