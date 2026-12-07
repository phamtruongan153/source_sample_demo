"""Platform behaviour: health, error contract, request id, security headers, body limit."""


async def test_health_endpoints(client):
    assert (await client.get("/health/live")).json() == {"status": "ok"}
    assert (await client.get("/health/ready")).json() == {"status": "ok"}


async def test_unknown_route_uses_error_contract(client):
    response = await client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "NOT_FOUND" and error["request_id"] == response.headers["x-request-id"]


async def test_request_id_propagation_and_validation(client):
    good = await client.get("/health/live", headers={"X-Request-ID": "trace-abc-12345"})
    assert good.headers["x-request-id"] == "trace-abc-12345"
    bad = await client.get("/health/live", headers={"X-Request-ID": "<script>"})
    assert bad.headers["x-request-id"] != "<script>"


async def test_security_headers(client):
    response = await client.get("/health/live")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "default-src 'none'" in response.headers["content-security-policy"]


async def test_body_size_limit(client):
    response = await client.post(
        "/api/v1/auth/login", content=b"x" * 2_000_000, headers={"content-type": "application/json"}
    )
    assert response.status_code == 413 and response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


async def test_openapi_exposed_in_test_env(client):
    schema = (await client.get("/api/v1/openapi.json")).json()
    assert "/sample/products" in schema["paths"]
    assert schema["servers"] == [{"url": "/api/v1"}]
