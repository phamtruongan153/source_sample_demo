# Module Roles & Permissions (vai trò và quyền)

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/roles/`, `frontend/src/features/roles/` |
| Trạng thái | Implemented; test API/integration chạy xanh local (2026-11-16) |
| Owner | BE Owner (RBAC); FE Owner (ma trận quyền) |
| ADR liên quan | [ADR-0008](../../adr/0008-security-tenant-policy.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Quản lý vai trò và gán permission theo catalogue có version (code). Đảm bảo quyền thay đổi có hiệu lực
ngay và không cho phép leo thang đặc quyền.

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Liệt kê catalogue permission | Tạo permission mới qua API (không được phép) |
| CRUD role tùy chỉnh (không phải system) | Sửa hoặc xóa system role `admin` |
| Gán permission cho role (thay thế toàn bộ) | Object-level permission |
| Xóa role khi không còn user dùng | Phân quyền theo tenant |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Admin/Viewer quyền đọc | Xem catalogue và danh sách role | `roles:read` |
| UC-02 | Admin | Tạo role với code và permission | `roles:manage` |
| UC-03 | Admin | Sửa tên/mô tả role | `roles:manage` |
| UC-04 | Admin | Thay bộ permission của role | `roles:manage` (+ không vượt quyền) |
| UC-05 | Admin | Xóa role chưa được gán | `roles:manage` |

## 4. Business rules

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | Permission code theo `<resource>:<action>`; chỉ code trong catalogue | 422 `UNKNOWN_PERMISSION` |
| BR-02 | Role code duy nhất; chuẩn hóa chữ thường | 409 `ROLE_CODE_TAKEN` |
| BR-03 | System role (`admin`) không sửa/xóa qua API; được đồng bộ bởi `seed-system` | 403/409 `SYSTEM_ROLE_PROTECTED` |
| BR-04 | Không gán permission mà actor không có | 403 `PRIVILEGE_ESCALATION` |
| BR-05 | Không gỡ permission mà actor không có khỏi role | 403 `PRIVILEGE_ESCALATION` |
| BR-06 | Role đang được gán cho user không xóa được | 409 `ROLE_IN_USE` |
| BR-07 | Thay đổi permission của role có hiệu lực ngay (quyền đọc từ DB mỗi request) | — |
| BR-08 | Mọi mutation ghi audit `role.created`, `role.updated`, `role.permissions_updated`, `role.deleted` | — |
| BR-09 | `permission_codes` tối đa 200 phần tử | 422 |

## 5. Permissions

Catalogue (13 code) trong `backend/app/domains/roles/catalogue.py`:

| Permission | Mô tả (theo catalogue) |
|---|---|
| `users:read` | Xem danh sách và chi tiết người dùng |
| `users:create` | Tạo người dùng |
| `users:update` | Cập nhật hồ sơ và vai trò người dùng |
| `users:disable` | Khóa / mở khóa người dùng |
| `roles:read` | Xem vai trò và quyền |
| `roles:manage` | Tạo, sửa, xóa vai trò và gán quyền |
| `audit:read` | Xem nhật ký kiểm toán |
| `settings:read` | Xem cấu hình hệ thống |
| `settings:update` | Cập nhật cấu hình hệ thống |
| `sample:read` / `sample:create` / `sample:update` / `sample:delete` | Thao tác sản phẩm mẫu |

System role `admin`: đủ mọi permission ở trên; read-only qua API. Role demo `editor`, `auditor`, `viewer` chỉ
được tạo bởi `seed-demo` và bị từ chối ngoài `local`/`test`.

## 6. Schema / ERD

Bảng `roles` (code unique, name, description, is_system), `permissions` (code unique, description),
`role_permissions` (PK role_id+permission_id; CASCADE), `user_roles` (xem module users).
Module roles sở hữu `user_roles` và `role_permissions`.

```mermaid
erDiagram
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : mapped
    ROLES ||--o{ USER_ROLES : contains
```

## 7. API

Path tương đối `/api/v1`. Router: `backend/app/domains/roles/router.py`.

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/permissions` | `roles:read` | 200 `PermissionRead[]` | 401, 403 |
| GET | `/roles` | `roles:read` | 200 `Page[RoleRead]` (`q`, `page`, `page_size`) | 401, 403 |
| POST | `/roles` | `roles:manage` | 201 `RoleRead` | 409 `ROLE_CODE_TAKEN`, 422 `UNKNOWN_PERMISSION`, 403 `PRIVILEGE_ESCALATION` |
| GET | `/roles/{role_id}` | `roles:read` | 200 | 404 `ROLE_NOT_FOUND` |
| PATCH | `/roles/{role_id}` | `roles:manage` | 200 | 403 `SYSTEM_ROLE_PROTECTED`, 404 |
| PUT | `/roles/{role_id}/permissions` | `roles:manage` | 200 | 422 `UNKNOWN_PERMISSION`, 403 `PRIVILEGE_ESCALATION`, 403 `SYSTEM_ROLE_PROTECTED` |
| DELETE | `/roles/{role_id}` | `roles:manage` | 204 | 409 `ROLE_IN_USE`, 403 `SYSTEM_ROLE_PROTECTED` |

Mẫu body tạo role (đúng `RoleCreate`):

```json
{ "code": "viewer-sample", "name": "Chỉ xem sản phẩm", "description": "", "permission_codes": ["sample:read"] }
```

Mẫu `RoleRead`: `id`, `code`, `name`, `is_system`, `description`, `permission_codes`, `user_count`, `created_at`,
`updated_at`.

## 8. UI states

Route: `/roles` (danh sách) và `/roles/$roleId` (chi tiết + ma trận quyền). Ma trận gom permission theo resource.

| Trạng thái | Hành vi |
|---|---|
| Loading / Empty / Error | `LoadingState`, `EmptyState`, `ErrorState` (có Thử lại) |
| Forbidden | `ForbiddenState` khi thiếu `roles:read` |
| System role | Hiển thị read-only; không có nút sửa/xóa |
| Thay quyền | `ConfirmDialog` trước khi lưu |

## 9. Error cases

| Mã | HTTP | Ghi chú |
|---|---|---|
| `ROLE_CODE_TAKEN` | 409 | Lỗi gắn vào field code |
| `UNKNOWN_PERMISSION` | 422 | Không xảy ra từ UI bình thường |
| `ROLE_IN_USE` | 409 | Thông báo: gỡ role khỏi user trước |
| `SYSTEM_ROLE_PROTECTED` | 403/409 | Không cho sửa system role |
| `PRIVILEGE_ESCALATION` | 403 | Không đủ quyền để cấp/gỡ permission này |
| `ROLE_NOT_FOUND` | 404 | `NotFoundState` |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_roles_api.py` | `test_permission_catalogue`, `test_role_crud_flow`, `test_unknown_permission_rejected`, `test_system_role_is_read_only`, `test_role_in_use_cannot_be_deleted`, `test_cannot_grant_permissions_actor_lacks`, `test_permission_changes_take_effect_immediately`, `test_unauthorized_access` |
| Integration | `backend/tests/integration/test_persistence_integration.py` | `test_catalogue_sync_is_idempotent` |
| E2E | `frontend/e2e/sample-products.spec.ts` | Tạo role `viewer-*` qua API và kiểm UI ẩn action (gián tiếp) |

## 11. Acceptance criteria (spec §10.4)

- [x] Unauthorized API 401/403 → `test_unauthorized_access`
- [x] Role in use conflict → `test_role_in_use_cannot_be_deleted`
- [x] Quyền thay đổi có hiệu lực → `test_permission_changes_take_effect_immediately`
- [x] Không vượt quyền → `test_cannot_grant_permissions_actor_lacks`
- [x] System role read-only → `test_system_role_is_read_only`
- [ ] Audit trước/sau đã redact cho role: có ghi action; **test kiểm nội dung before/after của role chưa thấy trong test list** — cần xác minh
- [ ] Permission matrix UI và xác nhận thay quyền: kiểm tra thủ công (docs-brief); chưa có component test

## 12. ADR liên quan

- [ADR-0008](../../adr/0008-security-tenant-policy.md)

## Giới hạn đã biết

- Ma trận quyền chỉ quản lý permission trong catalogue; thêm resource mới cần thay đổi code + migration/seed.
- Role demo chỉ có ở local/test.
