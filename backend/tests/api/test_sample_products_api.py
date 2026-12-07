"""Sample product CRUD: the full acceptance flow from the module spec."""

from sqlalchemy import func, select

from app.domains.audit.models import AuditLog
from tests.conftest import create_user, login

API = "/api/v1/sample/products"


async def test_full_crud_flow_with_audit(client, admin, db):
    created = await client.post(
        API,
        json={"sku": "kb-001", "name": "Keyboard", "price": "149.90", "description": "Mechanical"},
    )
    assert created.status_code == 201, created.text
    product = created.json()
    assert product["sku"] == "KB-001" and product["price"] == "149.90" and product["version"] == 1

    found = await client.get(API, params={"q": "keyb"})
    assert [p["id"] for p in found.json()["data"]] == [product["id"]]

    detail = await client.get(f"{API}/{product['id']}")
    assert detail.json()["name"] == "Keyboard"

    updated = await client.patch(
        f"{API}/{product['id']}", json={"version": 1, "price": "120.00", "status": "inactive"}
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["price"] == "120.00" and updated.json()["version"] == 2

    assert (await client.delete(f"{API}/{product['id']}")).status_code == 204
    assert (await client.get(f"{API}/{product['id']}")).status_code == 404

    actions = (
        await db.scalars(select(AuditLog.action).where(AuditLog.resource_id == product["id"]))
    ).all()
    assert sorted(actions) == [
        "sample.product_created",
        "sample.product_deleted",
        "sample.product_updated",
    ]
    update_log = (
        await db.scalars(select(AuditLog).where(AuditLog.action == "sample.product_updated"))
    ).one()
    assert update_log.metadata_redacted["before"]["price"] == "149.90"
    assert update_log.metadata_redacted["after"]["price"] == "120.00"


async def test_duplicate_sku_conflict(client, admin):
    await client.post(API, json={"sku": "DUP-1", "name": "A", "price": "1"})
    response = await client.post(API, json={"sku": "dup-1", "name": "B", "price": "2"})
    assert response.status_code == 409
    assert response.json()["error"]["details"] == [{"field": "sku", "code": "SKU_TAKEN"}]


async def test_invalid_price_and_fields(client, admin):
    negative = await client.post(API, json={"sku": "P-1", "name": "A", "price": "-1"})
    assert negative.status_code == 422
    precision = await client.post(API, json={"sku": "P-2", "name": "A", "price": "1.999"})
    assert precision.status_code == 422
    missing = await client.post(API, json={"name": "A", "price": "1"})
    assert {d["field"] for d in missing.json()["error"]["details"]} == {"sku"}


async def test_stale_version_conflict(client, admin):
    product = (await client.post(API, json={"sku": "V-1", "name": "A", "price": "1"})).json()
    await client.patch(f"{API}/{product['id']}", json={"version": 1, "name": "B"})
    stale = await client.patch(f"{API}/{product['id']}", json={"version": 1, "name": "C"})
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "STALE_VERSION"


async def test_active_product_cannot_be_deleted(client, admin):
    product = (await client.post(API, json={"sku": "A-1", "name": "A", "price": "1"})).json()
    response = await client.delete(f"{API}/{product['id']}")
    assert response.status_code == 409 and response.json()["error"]["code"] == "PRODUCT_ACTIVE"


async def test_sort_filter_and_pagination(client, admin):
    for i, price in enumerate(["30", "10", "20"]):
        await client.post(
            API, json={"sku": f"S-{i}", "name": f"Item {i}", "price": price, "status": "active"}
        )
    await client.post(API, json={"sku": "S-9", "name": "Off", "price": "5", "status": "inactive"})
    by_price = await client.get(API, params={"sort": "price", "status": "active"})
    assert [p["price"] for p in by_price.json()["data"]] == ["10.00", "20.00", "30.00"]
    page2 = await client.get(API, params={"sort": "-price", "page": 2, "page_size": 2})
    assert page2.json()["pagination"] == {"page": 2, "page_size": 2, "total": 4}
    assert [p["price"] for p in page2.json()["data"]] == ["10.00", "5.00"]
    assert (await client.get(API, params={"sort": "description"})).status_code == 422


async def test_unauthorized_read_and_mutation(client, make_client, db):
    assert (await make_client().get(API)).status_code == 401
    await create_user("viewer@example.com", permissions=("sample:read",))
    await login(client, "viewer@example.com")
    assert (await client.get(API)).status_code == 200
    response = await client.post(API, json={"sku": "N-1", "name": "A", "price": "1"})
    assert response.status_code == 403
    assert response.json()["error"]["details"] == [{"permission": "sample:create"}]
    count = await db.scalar(
        select(func.count()).select_from(AuditLog).where(AuditLog.action.like("sample.%"))
    )
    assert count == 0


async def test_empty_list(client, admin):
    response = await client.get(API)
    assert response.json() == {"data": [], "pagination": {"page": 1, "page_size": 20, "total": 0}}
