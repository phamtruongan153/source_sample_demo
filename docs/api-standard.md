# API standard

> Trạng thái: đối chiếu với `backend/app/main.py`, `backend/app/api/**`, `backend/app/domains/*/router.py`, `backend/app/core/exceptions.py` và `backend/openapi.json` ngày 2026-11-16.

Tài liệu này là contract HTTP của template: đường dẫn, envelope, lỗi, mã trạng thái, phân trang và danh sách endpoint. Đây là nguồn chuẩn để frontend và SDK sinh tự động.

## Contents

- [Base URL và OpenAPI](#base-url-và-openapi)
- [Quy ước](#quy-ước)
- [List envelope và phân trang](#list-envelope-và-phân-trang)
- [Error contract](#error-contract)
- [HTTP status](#http-status)
- [Error code catalogue](#error-code-catalogue)
- [X-Request-ID](#x-request-id)
- [OpenAPI và SDK](#openapi-và-sdk)
- [Endpoint inventory](#endpoint-inventory)

## Base URL và OpenAPI

- Sub-application `create_api_app` được mount tại `/api/v1` (`backend/app/main.py`). Đường dẫn trong OpenAPI là **tương đối** (`/auth/login`), với `servers: [{"url": "/api/v1"}]`.
- Đường dẫn đầy đủ qua gateway: `http://localhost:8080/api/v1/auth/login`.
- Health không nằm dưới `/api/v1`: `/health/live`, `/health/ready`.
- Operation ID = tên hàm handler (`generate_unique_id_function`), ví dụ `list_products`, `set_user_roles`. Đổi tên hàm là breaking change cho SDK.
- Docs (`/api/v1/docs`, `/api/v1/openapi.json`) chỉ bật khi `api_docs_enabled`: mặc định ở `local`, `test`, `development`, hoặc khi `DOCS_ENABLED=true`. Xem [configuration](configuration.md).

## Quy ước

| Quy ước | Quy tắc | Ví dụ |
|---|---|---|
| Prefix | `/api/v1` | `/api/v1/sample/products` |
| Resource | Danh từ số nhiều | `/users`, `/roles`, `/sample/products` |
| Path nhiều từ | kebab-case | `/audit-logs`, `/auth/change-password` |
| JSON key | snake_case ở wire | `full_name`, `page_size`, `csrf_token` |
| Method | GET đọc; POST tạo hoặc action; PATCH cập nhật một phần; PUT thay toàn bộ một quan hệ; DELETE xóa | `PUT /users/{id}/roles`, `PUT /roles/{id}/permissions` |
| Thành công | Trả DTO trực tiếp (không bọc `success`) | `201` với `ProductRead` |
| List | Envelope `data` + `pagination` | xem bên dưới |
| DELETE thành công | `204` không body | `DELETE /sample/products/{id}` |
| Logout, forgot, reset | `204` không body | `POST /auth/logout` |

Quy tắc bổ sung (spec §6.1):

- Không cho client chọn cột SQL tùy ý. Mọi sort qua whitelist, mọi filter qua tham số khai báo.
- Page size mặc định 20, tối đa 100.
- Breaking change phải có release note và migration guide. Chỉ tạo `/api/v2` khi cần duy trì song song.

## List envelope và phân trang

```json
{
  "data": [{"id": "...", "sku": "DEMO-001", "name": "Bàn phím cơ"}],
  "pagination": {"page": 1, "page_size": 20, "total": 5}
}
```

Tham số chung (`backend/app/shared/pagination.py`):

| Tham số | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|
| `page` | int | 1 | ≥ 1 |
| `page_size` | int | 20 | 1–100 |

Sort: tham số `sort` nhận `field` (tăng dần) hoặc `-field` (giảm dần). Field không nằm trong whitelist → `422` với `details[0] = {"field": "sort", "code": "INVALID_SORT", "allowed": [...]}`.

| Endpoint | Whitelist `sort` | Mặc định |
|---|---|---|
| `GET /sample/products` | `sku`, `name`, `price`, `created_at` | `-created_at` |
| `GET /users` | `email`, `full_name`, `created_at` | `-created_at` |
| `GET /audit-logs` | Không có tham số sort; thứ tự cố định `occurred_at desc, id desc` | — |

Filter theo endpoint:

- `GET /sample/products`: `q` (tìm `sku` hoặc `name`, ILIKE, tối đa 100 ký tự), `status` (`active` | `inactive`).
- `GET /audit-logs`: `actor_id`, `action` (≤100), `resource_type` (≤50), `resource_id` (≤100), `outcome` (`success` | `failure` | `denied`), `occurred_from`, `occurred_to`.
- `GET /users`: `q` (ILIKE trên `email` hoặc `full_name`, tối đa 100 ký tự), `status` (`active` | `disabled`).
- `GET /roles`: `q` (tối đa 100 ký tự, tìm theo mã hoặc tên role).

## Error contract

Mọi lỗi (trừ `/health/ready`, xem dưới) theo envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ",
    "details": [{"field": "sku", "code": "REQUIRED", "message": "Field required"}],
    "request_id": "9f2c1a7e-..."
  }
}
```

Quy tắc:

- `code` là máy đọc, ổn định. Frontend localize theo `code`.
- `details` là danh sách; mỗi phần tử có thể có `field`, `code`, `message`, và các key bổ sung theo ngữ cảnh.
  - Validation (422): `field` là đường dẫn field (`body`, `query`, `path` đã bị bỏ), `code` là `REQUIRED` cho field thiếu hoặc kiểu lỗi Pydantic viết hoa (`STRING_TOO_SHORT`, `DECIMAL_MAX_PLACES`...).
  - Quyền (403): `details = [{"permission": "users:update"}]` (key `permission`, không phải `field`/`code`).
- **Không echo input** của người dùng trong `details` (có thể chứa password).
- `request_id` lấy từ `X-Request-ID` (xem dưới). Không có stack trace.
- `/health/ready` trả `503` với body `{"status": "unavailable"}`, không theo envelope. Đây là ngoại lệ có chủ đích cho probe.

Frontend mapping: `ApiError` (`frontend/src/api/errors.ts`) đọc envelope này; `fieldErrors` gom `details[].field`.

## HTTP status

| Status | Ý nghĩa | Khi nào trong template |
|---|---|---|
| 200 | OK | Đọc, cập nhật, login |
| 201 | Created | `POST /users`, `/roles`, `/sample/products` |
| 204 | No content | DELETE, logout, forgot/reset password |
| 400 | Request sai hoặc input nghiệp vụ không hợp lệ | `INVALID_RESET_TOKEN`, `INVALID_CURRENT_PASSWORD`, `PASSWORD_REUSED`, `UNKNOWN_ROLE` |
| 401 | Chưa xác thực hoặc session hết hạn | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` |
| 403 | Đã xác thực nhưng thiếu quyền, hoặc CSRF/Origin không hợp lệ | `FORBIDDEN`, `CSRF_INVALID`, `CSRF_ORIGIN_MISMATCH`, `PRIVILEGE_ESCALATION` |
| 404 | Không tồn tại | `*_NOT_FOUND`, và route không có |
| 405 | Method không hỗ trợ | `PATCH`/`DELETE` trên `/audit-logs` |
| 409 | Xung đột: unique, version, trạng thái nghiệp vụ | `SKU_TAKEN`, `STALE_VERSION`, `ROLE_IN_USE`, `LAST_ADMIN` |
| 413 | Body vượt `MAX_REQUEST_BYTES` | `PAYLOAD_TOO_LARGE` (mặc định 1 MiB) |
| 422 | Schema validation hoặc giá trị không hợp lệ | `VALIDATION_ERROR`, `WEAK_PASSWORD`, `UNKNOWN_PERMISSION` |
| 429 | Vượt rate limit, kèm `Retry-After` | `RATE_LIMITED` |
| 500 | Lỗi hệ thống, không lộ chi tiết | `INTERNAL_ERROR` |
| 503 | Không sẵn sàng | `/health/ready` |

## Error code catalogue

Danh sách lấy từ code nguồn (`grep` các `code=` và class lỗi trong `backend/app`). Cột HTTP là status thực tế được cấu hình.

| Code | HTTP | Nguồn | Ý nghĩa |
|---|---|---|---|
| `VALIDATION_ERROR` | 422 | Pydantic, `InvalidSortError`, `InvalidSettingValueError` | Input không hợp lệ |
| `BAD_REQUEST` | 400 | `AppError` mặc định | Lỗi chung phía client |
| `UNAUTHENTICATED` | 401 | Không có cookie session | Chưa đăng nhập |
| `SESSION_EXPIRED` | 401 | Session không tồn tại, bị revoke, hết hạn absolute hoặc idle, hoặc tài khoản không còn active | Phiên hết hiệu lực |
| `INVALID_CREDENTIALS` | 401 | Login | Email hoặc mật khẩu sai, hoặc tài khoản bị khóa (message chung) |
| `FORBIDDEN` | 403 | `require_permission`, khóa user không có `users:disable` | Thiếu quyền |
| `CSRF_INVALID` | 403 | Thiếu hoặc sai `X-CSRF-Token` | CSRF |
| `CSRF_ORIGIN_MISMATCH` | 403 | Origin/Referer không thuộc `allowed_origins` | CSRF/Origin |
| `PRIVILEGE_ESCALATION` | 403 | Gán hoặc gỡ quyền vượt quyền của actor | Leo thang quyền |
| `INVALID_RESET_TOKEN` | 400 | Reset với token sai, hết hạn hoặc đã dùng | Token reset |
| `INVALID_CURRENT_PASSWORD` | 400 | Đổi mật khẩu với mật khẩu hiện tại sai | Đổi mật khẩu |
| `PASSWORD_REUSED` | 400 | Mật khẩu mới trùng mật khẩu hiện tại | Đổi mật khẩu |
| `WEAK_PASSWORD` | 422 | Không đạt policy (ngắn, dài, common) | Chính sách mật khẩu |
| `NOT_FOUND` | 404 | Route không tồn tại, mapping HTTP 404 chung | Không tìm thấy |
| `USER_NOT_FOUND` | 404 | User | — |
| `ROLE_NOT_FOUND` | 404 | Role | — |
| `PRODUCT_NOT_FOUND` | 404 | Sản phẩm | — |
| `AUDIT_LOG_NOT_FOUND` | 404 | Bản ghi audit | — |
| `SETTING_NOT_FOUND` | 404 | Key không có trong registry | — |
| `METHOD_NOT_ALLOWED` | 405 | Mapping HTTP 405 | — |
| `CONFLICT` | 409 | `ConflictError` mặc định | Xung đột chung |
| `EMAIL_TAKEN` | 409 | Tạo hoặc đổi email trùng | — |
| `ROLE_CODE_TAKEN` | 409 | Tạo role trùng `code` | — |
| `ROLE_IN_USE` | 409 | Xóa role đang gán cho user | — |
| `SYSTEM_ROLE_PROTECTED` | 409 | Sửa hoặc xóa role hệ thống | — |
| `LAST_ADMIN` | 409 | Khóa hoặc gỡ admin cuối cùng | — |
| `CANNOT_DISABLE_SELF` | 409 | Tự khóa chính mình | — |
| `SKU_TAKEN` | 409 | SKU trùng (`details` có `field: sku`) | — |
| `STALE_VERSION` | 409 | PATCH với `version` cũ | Optimistic locking |
| `PRODUCT_ACTIVE` | 409 | Xóa sản phẩm đang `active` | — |
| `PAYLOAD_TOO_LARGE` | 413 | Middleware giới hạn body | — |
| `RATE_LIMITED` | 429 | Rate limit, có `Retry-After` | — |
| `HTTP_ERROR` | khác | Fallback cho HTTP status không có mapping | — |
| `SERVICE_UNAVAILABLE` | 503 | Định nghĩa sẵn, hiện chưa được raise | — |
| `INTERNAL_ERROR` | 500 | Exception không xử lý | — |

Code chỉ dùng trong chi tiết (`details[].code`), không phải `error.code`: `REQUIRED`, `INVALID_SORT`, `SKU_TAKEN`, `INVALID`, `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `PASSWORD_TOO_COMMON`, `PASSWORD_REUSED`, `INVALID` (current password).

Code chỉ có ở phía frontend: `NETWORK_ERROR` (status 0), `UNKNOWN`.

Lưu ý: `error.<CODE>` và `field.<CODE>` trong i18n phải được bổ sung khi thêm code mới. Nếu thiếu, frontend fallback về message server.

## X-Request-ID

- Client gửi `X-Request-ID` là tùy chọn. Server **chấp nhận** nếu khớp `^[A-Za-z0-9._-]{8,64}$`; ngược lại tự sinh UUID.
- Giá trị được echo trong header response, trong `error.request_id`, trong log JSON và trong bản ghi audit (`audit_logs.request_id`).
- Frontend luôn gửi header này (`api/client.ts`).

Điều này cho phép truy vết một lỗi từ giao diện, qua log, đến bản ghi audit.

## OpenAPI và SDK

Quy trình (`Makefile`, `frontend/package.json`):

```text
make generate-client
  ├── backend: python -m app.cli export-openapi --output openapi.json   (APP_ENV=test, DB giả)
  └── frontend: openapi-typescript ../backend/openapi.json -o src/api/generated/schema.d.ts
                + prettier --write src/api/generated
```

Quy tắc:

- `backend/openapi.json` và `frontend/src/api/generated/` là **artifact được commit**. Không sửa tay.
- Sau mỗi thay đổi endpoint hoặc schema: chạy `make generate-client`, commit cả hai.
- CI job `contract-drift` chạy lại generate và `git diff --exit-code -- backend/openapi.json frontend/src/api/generated`. Nếu lệch, CI fail. `make check-frontend` làm cùng việc cục bộ.
- Generator được pin trong `package.json` (`openapi-typescript ^7.13.0`). Feature API bọc SDK qua `api` và `unwrap` (`frontend/src/api/client.ts`).

Số liệu hiện tại: `backend/openapi.json` có **29 operation** (đếm từ file đã commit).

## Endpoint inventory

Bảng dưới được đối chiếu với `backend/openapi.json` và các `router.py`. Cột "Quyền" là guard `require_permission`; "Công khai" nghĩa là không có session, chỉ có `require_trusted_origin` hoặc không guard.

| Method | Path | Operation ID | Quyền | Ghi chú |
|---|---|---|---|---|
| POST | `/auth/login` | `login` | Công khai (trusted origin) | Đặt cookie `lsft_session`; trả `LoginResponse` (`user`, `csrf_token`) |
| GET | `/auth/me` | `get_me` | Đã đăng nhập | `MeRead` gồm `roles`, `permissions` |
| GET | `/auth/csrf` | `get_csrf_token` | Đã đăng nhập | Trả `csrf_token` của session hiện tại |
| POST | `/auth/logout` | `logout` | Đã đăng nhập | 204; revoke session và xóa cookie |
| POST | `/auth/forgot-password` | `forgot_password` | Công khai (trusted origin) | 204 dù e-mail có tồn tại hay không |
| POST | `/auth/reset-password` | `reset_password` | Công khai (trusted origin) | 204; token một lần |
| POST | `/auth/change-password` | `change_password` | Đã đăng nhập | Revoke mọi session, cấp session và `csrf_token` mới |
| GET | `/users` | `list_users` | `users:read` | Phân trang, `q`, `status`, sort `email`/`full_name`/`created_at` |
| POST | `/users` | `create_user` | `users:create` | 201; admin tạo kèm mật khẩu ban đầu |
| GET | `/users/{user_id}` | `get_user` | `users:read` | — |
| PATCH | `/users/{user_id}` | `update_user` | `users:update` | Đổi `full_name`, `status`; khóa cần `users:disable` |
| PUT | `/users/{user_id}/roles` | `set_user_roles` | `users:update` | Body `role_ids`; kiểm tra escalation |
| GET | `/permissions` | `list_permissions` | `roles:read` | Danh sách catalogue, không phân trang |
| GET | `/roles` | `list_roles` | `roles:read` | Phân trang |
| POST | `/roles` | `create_role` | `roles:manage` | 201 |
| GET | `/roles/{role_id}` | `get_role` | `roles:read` | — |
| PATCH | `/roles/{role_id}` | `update_role` | `roles:manage` | Không sửa role hệ thống |
| PUT | `/roles/{role_id}/permissions` | `set_role_permissions` | `roles:manage` | Body `permission_codes`; kiểm tra escalation |
| DELETE | `/roles/{role_id}` | `delete_role` | `roles:manage` | 204; `ROLE_IN_USE` nếu đang gán |
| GET | `/audit-logs` | `list_audit_logs` | `audit:read` | Chỉ đọc; bộ lọc theo mục error/query ở trên |
| GET | `/audit-logs/{audit_log_id}` | `get_audit_log` | `audit:read` | — |
| GET | `/settings/public` | `get_public_settings` | Công khai | `display_name`, `default_timezone`, `default_locale` |
| GET | `/settings` | `list_settings` | `settings:read` | Mỗi item có `key`, `value`, `default`, `is_default` |
| PATCH | `/settings/{key}` | `update_setting` | `settings:update` | Body `value`; validate theo registry |
| GET | `/sample/products` | `list_products` | `sample:read` | Phân trang, `q`, `status`, sort |
| POST | `/sample/products` | `create_product` | `sample:create` | 201 |
| GET | `/sample/products/{product_id}` | `get_product` | `sample:read` | — |
| PATCH | `/sample/products/{product_id}` | `update_product` | `sample:update` | Bắt buộc `version` |
| DELETE | `/sample/products/{product_id}` | `delete_product` | `sample:delete` | 204; chỉ khi `inactive` |

Ngoài `/api/v1`: `GET /health/live`, `GET /health/ready` (không guard).

Ghi chú về số liệu: brief nội bộ ghi "23 endpoint", nhưng `backend/openapi.json` có 29 operation và danh sách trên khớp với 29. Tài liệu này dùng số đếm từ file đã commit.

## Liên quan

- [Backend standard](backend-standard.md) — cách map exception sang error contract
- [Frontend standard](frontend-standard.md) — transport, `ApiError`, query key
- [Security](security.md) — CSRF, cookie, rate limit
- [Database standard](database-standard.md) — DTO và constraint
- [Testing standard](testing-standard.md) — API test
