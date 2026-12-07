# Module Settings (cấu hình runtime không bí mật)

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/settings/`, `frontend/src/features/settings/` |
| Trạng thái | Implemented; test API chạy xanh local (2026-11-16) |
| Owner | BE Owner; FE Owner |
| ADR liên quan | [ADR-0008](../../adr/0008-security-tenant-policy.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Cho admin chỉnh một tập nhỏ cấu hình hiển thị (tên ứng dụng, múi giờ, ngôn ngữ mặc định) qua UI/API, có
validation kiểu và audit. Không dùng để cấu hình hạ tầng hoặc bí mật.

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Allowlist key có kiểu và validation | Thêm key tự do |
| Endpoint công khai cho branding trước đăng nhập | Thay đổi DB URL, SESSION_SECRET, credential cloud |
| Audit khi cập nhật | Cấu hình theo tenant |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Người dùng chưa đăng nhập | Lấy branding và locale/timezone công khai | Public |
| UC-02 | Người có quyền đọc | Xem toàn bộ setting, default, trạng thái đã đổi | `settings:read` |
| UC-03 | Admin | Đổi giá trị một setting | `settings:update` |

## 4. Business rules

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | Chỉ key trong allowlist `backend/app/domains/settings/registry.py`: `display_name`, `default_timezone`, `default_locale` | 404 `SETTING_NOT_FOUND` |
| BR-02 | `display_name`: 1–100 ký tự, strip khoảng trắng | 422 `VALIDATION_ERROR` |
| BR-03 | `default_timezone`: tên IANA hợp lệ (zoneinfo) | 422 |
| BR-04 | `default_locale`: `vi` hoặc `en` | 422 |
| BR-05 | Giá trị mặc định lấy từ `backend/app/core/project.py`, khi chưa có bản ghi | — |
| BR-06 | Key `public=True` lộ qua `GET /settings/public` không cần đăng nhập | — |
| BR-07 | Mọi cập nhật ghi `settings.updated` trong cùng transaction | — |

## 5. Permissions

| Permission | Endpoint |
|---|---|
| `settings:read` | `GET /settings` |
| `settings:update` | `PATCH /settings/{key}` |
| — (public) | `GET /settings/public` |

## 6. Schema / ERD

Bảng `system_settings`: `key` (PK), `value_json` (JSONB), `updated_by` (FK SET NULL), `updated_at`.

```mermaid
erDiagram
    USERS o|--o{ SYSTEM_SETTINGS : updates
```

## 7. API

Path tương đối `/api/v1`. Router: `backend/app/domains/settings/router.py`.

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/settings/public` | Public | 200 `PublicSettings` | — |
| GET | `/settings` | `settings:read` | 200 `SettingRead[]` | 401, 403 |
| PATCH | `/settings/{key}` | `settings:update` | 200 `SettingRead` | 404 `SETTING_NOT_FOUND`, 422, 403 |

Mẫu body cập nhật (`SettingUpdate`):

```json
{ "value": "Cổng Nội bộ LiftSoft" }
```

Mẫu `PublicSettings`: `display_name`, `default_timezone`, `default_locale`.

Ghi chú: `GET /settings/public` không nằm trong bảng spec §10 gốc; được thêm để trang đăng nhập có branding và
timezone (docs-brief).

## 8. UI states

Route `/settings`. Form với các field tương ứng key; nút lưu có `loading`.

| Trạng thái | Hành vi |
|---|---|
| Loading / Error | Skeleton / `ErrorState` có Thử lại |
| Forbidden | `ForbiddenState` khi thiếu `settings:read`; nút lưu ẩn nếu thiếu `settings:update` |
| Success | Toast "Đã lưu thay đổi" |
| Timezone | Select luôn bao gồm giá trị đang lưu (xem [UI quality](../../ui-quality.md)) |

Frontend đọc `GET /settings/public` khi khởi động để đặt `document.title` và locale.

## 9. Error cases

| Mã | HTTP | Ghi chú |
|---|---|---|
| `SETTING_NOT_FOUND` | 404 | Key không nằm trong allowlist |
| `VALIDATION_ERROR` | 422 | Sai kiểu, timezone không hợp lệ |
| `FORBIDDEN` | 403 | Thiếu permission |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_audit_settings_api.py` | `test_settings_read_update_and_validation`, `test_public_settings_without_session`, `test_settings_permissions` |
| Unit | `backend/tests/unit/test_core_unit.py` | `test_settings_fail_fast_in_production_with_insecure_values` (cấu hình app, không phải setting runtime) |
| FE | `frontend/src/lib/format.test.ts` | `renders in the requested timezone` |

## 11. Acceptance criteria (spec §10.6)

- [x] Typed validation và allowlist → `test_settings_read_update_and_validation`
- [x] Quyền đọc/ghi → `test_settings_permissions`
- [x] Audit khi đổi → rule BR-07 (kiểm qua test audit chung; **chưa có assert riêng cho `settings.updated`**)
- [x] Public branding không cần session → `test_public_settings_without_session`

## 12. ADR liên quan

- [ADR-0008](../../adr/0008-security-tenant-policy.md)

## Giới hạn đã biết

- Không có tính năng thay đổi DB/secret từ UI (đúng thiết kế).
- Thay đổi `default_locale` ảnh hưởng ngôn ngữ shell; chuỗi trong feature còn inline tiếng Việt.
