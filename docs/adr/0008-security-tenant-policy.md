# ADR-0008: Chính sách bảo mật và phạm vi tenant (single-tenant ở v1)

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead (BE Owner phối hợp) |

## Context

Template phục vụ dự án nội bộ. Spec §9.2 và §10 yêu cầu RBAC default deny, chống privilege escalation, audit
mọi mutation nhạy cảm, và nói rõ rằng core v1 là **single-tenant**: không được tự nhận là an toàn multi-tenant.
Spec §9.2 cũng yêu cầu tenant isolation riêng và test cross-tenant nếu dự án cần nhiều tenant.

Những gì đã được triển khai và kiểm thử:

- Catalogue permission `<resource>:<action>` (13 code) trong `backend/app/domains/roles/catalogue.py`. Role `admin`
  là system role, đủ mọi permission, chỉ đọc qua API, được đồng bộ bởi `seed-system`.
- Guard `require_permission(code)` (default deny) đọc permission từ DB theo từng request, nên thay đổi quyền có
  hiệu lực ngay.
- Quy tắc chống escalation: chỉ gán permission mà actor đang có; không gỡ permission actor không có; chỉ gán role
  có permission ⊆ của actor; không khóa/hạ admin cuối cùng (`LAST_ADMIN`); không tự khóa mình
  (`CANNOT_DISABLE_SELF`); role đang dùng không xóa được (`ROLE_IN_USE`); system role không sửa được
  (`SYSTEM_ROLE_PROTECTED`).
- Audit ghi trong cùng transaction với mutation; log/audit redact key nhạy cảm và mask email.
- Frontend ẩn menu/action theo permission chỉ là UX; backend là ranh giới bảo mật.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn cho v1 |
|---|---|---|---|
| A. Multi-tenant ngay bằng `tenant_id` ở mọi bảng | Sẵn sàng cho SaaS | Thêm phức tạp ở mọi query, unique constraint, test; không có yêu cầu thực tế | Vượt phạm vi v1 (spec §1.3, §10 extension) |
| B. Schema-per-tenant | Cách ly mạnh ở DB | Vận hành migration nhiều schema; khó với template nhỏ | Không cần ở v1 |
| C. Row-level security của PostgreSQL | Enforce ở DB | Thêm lớp cấu hình và kiểm thử; cần thiết kế session variable | Chưa có nhu cầu; có thể là extension |
| D. ABAC/policy engine ngoài (OPA, Casbin) | Chính sách linh hoạt | Thêm dependency và vận hành | RBAC catalogue đủ cho v1 |
| E. RBAC catalogue + guard + service rule (được chọn) | Đơn giản, test được, không phụ thuộc ngoài | Chưa có object-level scope | — |

## Decision

- v1 là **single-tenant**. Tài liệu và code không khẳng định an toàn cho multi-tenant.
- Authorization: RBAC default deny ở router (`require_permission`), kiểm tra lại trong service khi cần scope.
- Quyền admin được kiểm soát bằng các rule chống escalation và last-admin guard (xem danh sách trên).
- Mọi mutation trên user, role, settings, sample ghi audit trong cùng transaction; audit lỗi thì mutation rollback.
- Extension multi-tenant (khi cần) phải có ADR riêng và bao gồm: cột `tenant_id` trên mọi bảng tenant-scoped,
  mọi query scope theo tenant, unique constraint theo tenant, migration/backfill, và test cross-tenant (IDOR).
- Rate limit: in-memory cho single instance; production nhiều replica phải có limiter ở gateway/shared store.
- Secret chỉ đi qua environment/Secret Manager; không có secret trong `system_settings`.

## Consequences and trade-offs

- Lợi ích: rule bảo mật có test: `test_role_assignment_cannot_escalate_privileges`, `test_last_admin_guard`,
  `test_cannot_grant_permissions_actor_lacks`, `test_system_role_is_read_only`, `test_role_in_use_cannot_be_deleted`.
- Chi phí: dự án cần tenant phải làm lại phần scope; không có "bật tenant" bằng một cờ.
- Giới hạn đã biết: không có object-level permission chi tiết; không có MFA trong core (extension theo spec §9.1);
  invite flow chưa có (admin đặt mật khẩu ban đầu).

## Migration and rollback

- Chuyển sang multi-tenant: migration thêm `tenant_id` NOT NULL có backfill, đổi unique constraint thành composite,
  và thêm scope vào repository. Thực hiện trên ADR mới, có test cross-tenant trước khi merge.
- Thay đổi chính sách permission: sửa catalogue + migration/seed, bổ sung test; không sửa tay bảng `permissions`.
- Rollback quyền: đổi role/permission qua API (có audit); không xóa lịch sử audit.

## References

- Spec §9.2 (RBAC), §9.3 (Security baseline), §10.4 (Roles), §10.5 (Audit), §1.3 (ngoài phạm vi)
- `backend/app/domains/roles/catalogue.py`, `backend/app/domains/auth/dependencies.py`,
  `backend/app/domains/users/service.py`, `backend/app/domains/audit/service.py`
- `backend/tests/api/test_roles_api.py`, `backend/tests/api/test_users_api.py`
- [Bảo mật](../security.md), [module roles](../modules/roles/README.md), [module audit](../modules/audit/README.md)
- ADR liên quan: [ADR-0003](./0003-session-vs-jwt-sso.md)
