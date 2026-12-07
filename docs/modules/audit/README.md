# Module Audit (nhật ký kiểm toán)

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/audit/`, `frontend/src/features/audit/` |
| Trạng thái | Implemented; test API/unit/integration chạy xanh local (2026-11-16) |
| Owner | BE Owner |
| ADR liên quan | [ADR-0008](../../adr/0008-security-tenant-policy.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Ghi lại các thao tác nhạy cảm (xác thực, user, role, settings, sample) với actor, thời điểm, kết quả và
request ID, để truy vết. Chỉ đọc qua API.

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Ghi event trong cùng transaction với mutation | Retention/purge tự động (policy của dự án) |
| List có filter, detail, sắp xếp xác định | Export CSV/SIEM streaming |
| Redact metadata | Ghi event của đọc dữ liệu (không có) |
| UI đọc-only có nhãn timezone | Sửa/xóa audit qua API (không có, trả 405) |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Admin/Auditor | Tìm audit theo actor, action, resource, outcome, khoảng thời gian | `audit:read` |
| UC-02 | Admin/Auditor | Xem chi tiết một event | `audit:read` |

## 4. Business rules

| ID | Rule |
|---|---|
| BR-01 | Mutation và audit cùng transaction: audit lỗi → mutation rollback (test tích hợp chứng minh). |
| BR-02 | Event đăng nhập thất bại được commit trước khi trả lỗi. |
| BR-03 | `metadata_redacted` không chứa password, token, session, cookie, hash; giữ các trường nghiệp vụ (before/after). |
| BR-04 | `actor_email` là snapshot; `actor_id` FK `SET NULL` khi xóa user. |
| BR-05 | `request_id` lấy từ `X-Request-ID` đã xác thực định dạng hoặc được sinh mới. |
| BR-06 | Sắp xếp xác định: `occurred_at` desc, `id` desc. |
| BR-07 | Không có endpoint sửa/xóa; method khác → 405. |

## 5. Permissions

`audit:read` cho cả list và detail.

## 6. Schema / ERD

Bảng `audit_logs`: `id`, `actor_id` (FK SET NULL), `actor_email`, `action` (index), `resource_type` + `resource_id`
(index), `outcome` (CHECK `success|failure|denied`), `request_id`, `occurred_at` + `id` (index), `metadata_redacted` (JSONB).

Danh sách action đã ghi (xác minh bằng grep trong `backend/app`):

| Nhóm | Action |
|---|---|
| auth | `auth.login`, `auth.logout`, `auth.password_reset_requested`, `auth.password_reset`, `auth.password_changed` |
| user | `user.created`, `user.updated`, `user.roles_updated` |
| role | `role.created`, `role.updated`, `role.permissions_updated`, `role.deleted` |
| settings | `settings.updated` |
| sample | `sample.product_created`, `sample.product_updated`, `sample.product_deleted` |

## 7. API

Path tương đối `/api/v1`. Router: `backend/app/domains/audit/router.py`.

| Method | Path | Permission | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/audit-logs` | `audit:read` | 200 `Page[AuditLogRead]` | 401, 403, 422 |
| GET | `/audit-logs/{audit_log_id}` | `audit:read` | 200 | 404 `AUDIT_LOG_NOT_FOUND` |
| PATCH/PUT/DELETE | `/audit-logs...` | — | 405 | — |

Filter (query): `actor_id`, `action` (≤100), `resource_type` (≤50), `resource_id` (≤100), `outcome`
(`success|failure|denied`), `occurred_from`, `occurred_to`, `page`, `page_size`.

Mẫu query: `GET /api/v1/audit-logs?action=sample.product_deleted&page_size=20`.

## 8. UI states

Route `/audit-logs`. Bảng đọc-only; filter đẩy lên URL (`auditSearchSchema`). Thời gian hiển thị theo
`default_timezone` với nhãn múi giờ (ví dụ "GMT+7").

| Trạng thái | Hành vi |
|---|---|
| Loading / Empty / Error | Theo `DataTable` |
| Forbidden | `ForbiddenState` khi thiếu `audit:read` |

## 9. Error cases

| Mã | HTTP | Ghi chú |
|---|---|---|
| `AUDIT_LOG_NOT_FOUND` | 404 | Detail không tồn tại |
| `VALIDATION_ERROR` | 422 | Filter sai định dạng |
| `FORBIDDEN` | 403 | Thiếu `audit:read` |

## 10. Tests

| Lớp | File | Tên test |
|---|---|---|
| API | `backend/tests/api/test_audit_settings_api.py` | `test_audit_list_filters_and_detail`, `test_audit_is_read_only_and_guarded` |
| API | `backend/tests/api/test_sample_products_api.py` | `test_full_crud_flow_with_audit` (audit đúng action sau CRUD) |
| Unit | `backend/tests/unit/test_core_unit.py` | `test_audit_metadata_redaction_keeps_business_fields` |
| Integration | `backend/tests/integration/test_persistence_integration.py` | `test_audit_failure_rolls_back_mutation`, `test_mutation_and_audit_commit_together` |
| E2E | `frontend/e2e/sample-products.spec.ts` | Mở `/audit-logs?action=sample.product_deleted` và thấy event |

## 11. Acceptance criteria (spec §10.5)

- [x] Filter và pagination xác định → `test_audit_list_filters_and_detail`
- [x] Không có update/delete → `test_audit_is_read_only_and_guarded`
- [x] Rollback khi audit lỗi → `test_audit_failure_rolls_back_mutation`
- [x] Redaction → `test_audit_metadata_redaction_keeps_business_fields`
- [x] Request ID → có trong schema và được ghi; kiểm qua `test_request_id_propagation_and_validation` (platform)
- [ ] Failed security events ghi "riêng an toàn": hiện là cùng bảng với `outcome=failure`; không có bảng/kênh riêng — ghi nhận là thiết kế hiện tại

## 12. ADR liên quan

- [ADR-0008](../../adr/0008-security-tenant-policy.md)

## Giới hạn đã biết

- Retention và export là policy của dự án, chưa có job purge.
- Không có kiểm soát tính toàn vẹn (hash chain); append-only chỉ đảm bảo ở tầng ứng dụng (spec §10.1).
