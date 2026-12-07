# Module Users (quản lý người dùng)

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/users/`, `frontend/src/features/users/` |
| Trạng thái | Implemented; test API/integration chạy xanh local (2026-11-16) |
| Owner | BE Owner; FE Owner (màn hình) |
| ADR liên quan | [ADR-0008](../../adr/0008-security-tenant-policy.md), [ADR-0003](../../adr/0003-session-vs-jwt-sso.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Admin tạo tài khoản, xem danh sách/chi tiết, cập nhật họ tên, khóa/mở khóa và gán vai trò. Không có
self-signup và không có hard delete mặc định.

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Tạo user với mật khẩu ban đầu do admin đặt | Invite flow qua email (extension) |
| Danh sách có tìm kiếm, lọc status, sắp xếp, phân trang | Xóa user vĩnh viễn (không có) |
| Khóa/mở khóa (revoke session) | Hồ sơ tự sửa (thuộc module auth `/profile`) |
| Gán role (`PUT /users/{id}/roles`) | Import hàng loạt, SCIM |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Admin | Xem danh sách người dùng | `users:read` |
| UC-02 | Admin | Tạo người dùng với mật khẩu ban đầu và role | `users:create` (+ quyền gán role) |
| UC-03 | Admin | Sửa họ tên | `users:update` |
| UC-04 | Admin | Gán lại role | `users:update` (+ không vượt quyền) |
| UC-05 | Admin | Khóa / mở khóa | `users:disable` |

## 4. Business rules

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | Email duy nhất, lưu chữ thường (DB có CHECK lowercase) | 409 `EMAIL_TAKEN` |
| BR-02 | Mật khẩu ban đầu theo password policy | 422 / `WEAK_PASSWORD` |
| BR-03 | Role gán phải tồn tại | 404/422 `UNKNOWN_ROLE` |
| BR-04 | Không gán role có quyền vượt actor (privilege escalation) | 403 `PRIVILEGE_ESCALATION` |
| BR-05 | Không khóa admin cuối cùng đang active hoặc bỏ admin khỏi người đó khi là admin cuối | 409 `LAST_ADMIN` |
| BR-06 | Không tự khóa chính mình | 409 `CANNOT_DISABLE_SELF` |
| BR-07 | Đổi trạng thái (disable/enable) cần `users:disable` | 403 `FORBIDDEN` |
| BR-08 | Khóa user revoke toàn bộ session của user đó | — |
| BR-09 | Mọi mutation ghi audit (`user.created`, `user.updated`, `user.roles_updated`) trong cùng transaction | — |
| BR-10 | Response không bao giờ chứa `password_hash` | — |
| BR-11 | Sort whitelist: `email`, `full_name`, `created_at`; mặc định `-created_at`; `page_size` tối đa 100 | 422 `INVALID_SORT` |

## 5. Permissions

| Permission | Endpoint | Ghi chú |
|---|---|---|
| `users:read` | `GET /users`, `GET /users/{user_id}` | |
| `users:create` | `POST /users` | |
| `users:update` | `PATCH /users/{user_id}`, `PUT /users/{user_id}/roles` | |
| `users:disable` | Đổi `status` qua `PATCH` | Kiểm tra trong service |

## 6. Schema / ERD

Bảng `users` (email unique + CHECK lowercase, full_name, password_hash, status CHECK `active|disabled`,
last_login_at, timestamps) và bảng nối `user_roles` (PK `user_id`+`role_id`; user FK CASCADE, role FK RESTRICT).

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : assigned
    ROLES ||--o{ USER_ROLES : contains
```

Audit: `audit_logs.actor_id` là FK `SET NULL`, có `actor_email` snapshot — xóa user không mất lịch sử.

## 7. API

Path tương đối `/api/v1`. Router: `backend/app/domains/users/router.py`.

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/users` | `users:read` | 200 `Page[UserRead]` | 401, 403, 422 |
| POST | `/users` | `users:create` | 201 `UserRead` | 409 `EMAIL_TAKEN`, 422, 403 |
| GET | `/users/{user_id}` | `users:read` | 200 | 404 `USER_NOT_FOUND` |
| PATCH | `/users/{user_id}` | `users:update` / `users:disable` | 200 | 404, 409 `LAST_ADMIN`, 409 `CANNOT_DISABLE_SELF`, 403 |
| PUT | `/users/{user_id}/roles` | `users:update` | 200 | 404 `UNKNOWN_ROLE`/`USER_NOT_FOUND`, 403 `PRIVILEGE_ESCALATION`, 409 `LAST_ADMIN` |

Query list: `q` (≤100 ký tự), `status` (`active`|`disabled`), `sort`, `page`, `page_size`.

Mẫu body tạo user (tên field đúng `UserCreate`):

```json
{ "email": "linh@example.com", "full_name": "Nguyễn Thị Linh", "password": "••••••••••", "role_ids": ["<uuid>"] }
```

Mẫu response `UserRead`: `id`, `email`, `full_name`, `status`, `last_login_at`, `roles` (RoleSummary), `created_at`,
`updated_at`. Không có trường mật khẩu.

## 8. UI states

Route: `/users` (danh sách + dialog tạo/sửa/gán role/khóa). Quyền: menu chỉ hiện khi có `users:read`.

| Trạng thái | Hành vi |
|---|---|
| Loading | Skeleton bảng (`LoadingState`) |
| Empty | "Chưa có dữ liệu" (`EmptyState`) |
| Error | `ErrorState` có nút Thử lại |
| Forbidden | `ForbiddenState` khi gọi trực tiếp URL không đủ quyền |
| Success | Toast; danh sách refetch |
| Khóa | `ConfirmDialog` nêu rõ tên user; nút đỏ |

## 9. Error cases

| Mã | HTTP | Ghi chú UI |
|---|---|---|
| `EMAIL_TAKEN` | 409 | Lỗi gắn vào field email |
| `WEAK_PASSWORD` | 422/400 | Lỗi gắn vào field password |
| `UNKNOWN_ROLE` | 422/404 | Thông báo chung |
| `PRIVILEGE_ESCALATION` | 403 | Thông báo chung: không đủ quyền gán vai trò này |
| `LAST_ADMIN` | 409 | Không cho khóa/bỏ admin cuối |
| `CANNOT_DISABLE_SELF` | 409 | Không cho tự khóa |
| `USER_NOT_FOUND` | 404 | `NotFoundState` |
| `INVALID_SORT` | 422 | Không xảy ra từ UI (sort whitelist ở FE) |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_users_api.py` | `test_create_list_get_update_user`, `test_duplicate_email_conflict`, `test_invalid_fields_and_weak_password`, `test_invalid_sort_rejected`, `test_page_size_limit`, `test_requires_permissions` |
| API | cùng file | `test_role_assignment_cannot_escalate_privileges`, `test_set_roles_and_audit_before_after`, `test_unknown_role_rejected`, `test_last_admin_guard`, `test_cannot_disable_self`, `test_disable_requires_users_disable_permission`, `test_disable_user_revokes_sessions`, `test_user_not_found` |
| Integration | `backend/tests/integration/test_persistence_integration.py` | `test_db_enforces_lowercase_unique_email`, `test_user_delete_keeps_audit_history` |
| FE | `frontend/src/features/users/` | Chưa có test component riêng (xem mục 12) |
| E2E | — | Chưa có E2E cho users |

## 11. Acceptance criteria (spec §10.3)

- [x] Duplicate email 409 → `test_duplicate_email_conflict`
- [x] Invalid fields 422 → `test_invalid_fields_and_weak_password`
- [x] Role assignment không vượt quyền → `test_role_assignment_cannot_escalate_privileges`
- [x] Inactive session bị revoke → `test_disable_user_revokes_sessions`
- [x] Last admin guard → `test_last_admin_guard`
- [x] Audit ghi actor/resource → `test_set_roles_and_audit_before_after`
- [x] Không render password hash → kiểm qua schema `UserRead` (không có field); không có test response-body riêng
- [ ] UI enable/disable confirmation và role assignment: **chưa có E2E/component test tự động**; đã kiểm tra thủ công trên trình duyệt (docs-brief)

## 12. ADR liên quan

- [ADR-0008](../../adr/0008-security-tenant-policy.md)
- [ADR-0003](../../adr/0003-session-vs-jwt-sso.md)

## Giới hạn đã biết

- Không có invite; admin đặt mật khẩu ban đầu và phải truyền kênh an toàn cho người dùng.
- Không có hard delete; cần quy trình retention/PII riêng của dự án nếu yêu cầu xóa dữ liệu cá nhân.
