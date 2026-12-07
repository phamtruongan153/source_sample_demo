# ADR-0003: Server-side session cookie + CSRF synchronizer token thay vì JWT trong browser

| Trường | Giá trị |
|---|---|
| Status | Proposed |
| Date | 2026-11-16 |
| Owner | Template Owner/Tech Lead |

## Context

Ứng dụng browser (SPA) cần đăng nhập, phiên làm việc, logout có hiệu lực ngay, và khóa user phải
chặn phiên đang tồn tại. Spec §9.1 yêu cầu: không lưu token trong `localStorage`, cookie HttpOnly +
Secure (HTTPS) + SameSite, CSRF cho mọi request thay đổi trạng thái, và session revoke khi logout,
khóa user hoặc đổi mật khẩu.

Hiện trạng đã triển khai và có test (xem [module auth](../modules/auth/README.md)):

- Cookie `lsft_session`: `HttpOnly`, `SameSite=Lax`, `Secure` theo `COOKIE_SECURE`, `path=/`,
  `max-age = SESSION_MAX_HOURS`.
- Token: 256-bit (`secrets.token_urlsafe(32)`); DB chỉ lưu SHA-256 (`sessions.token_hash`).
- Idle timeout `SESSION_IDLE_MINUTES` (mặc định 30; `last_seen_at` cập nhật tối đa mỗi 60 s);
  absolute timeout `SESSION_MAX_HOURS` (mặc định 12).
- CSRF: synchronizer token = `HMAC-SHA256(SESSION_SECRET, "csrf:" + session_token)`. Trả về từ
  `POST /auth/login`, `POST /auth/change-password`, `GET /auth/csrf`. Client gửi header `X-CSRF-Token`.
  Kiểm tra được thực hiện trong `get_principal` (`backend/app/domains/auth/dependencies.py`) nên mọi
  mutation xác thực đều được bảo vệ mặc định. So sánh bằng `constant_time_equals`.
- Origin/Referer: với request thay đổi trạng thái, Origin (hoặc Referer) phải thuộc `allowed_origins` =
  origin của `APP_BASE_URL` + `CORS_ORIGINS`. Áp dụng cả endpoint công khai (login, forgot, reset) qua
  `require_trusted_origin`. Request không có cả Origin lẫn Referer được phép (client không phải browser),
  nhưng vẫn phải có CSRF token nếu đã xác thực.

## Alternatives considered

| Phương án | Ưu điểm | Nhược điểm | Lý do không chọn |
|---|---|---|---|
| A. JWT access token lưu `localStorage` | Đơn giản với SPA; stateless | Bị đánh cắp qua XSS; khó thu hồi ngay; spec cấm | Vi phạm SEC-01 |
| B. JWT trong cookie HttpOnly (stateless) | Không cần tra DB mỗi request | Logout/khóa user cần denylist (mất stateless); thời hạn token và refresh flow phức tạp | Lợi ích stateless không bù chi phí revoke |
| C. Double-submit cookie CSRF (không lưu state) | Không cần lưu CSRF token phía server | Phụ thuộc cấu hình cookie/subdomain; dễ sai khi có cookie injection từ subdomain | Chọn synchronizer token gắn với session, rotate theo login/đổi mật khẩu |
| D. Session server-side + synchronizer CSRF (được chọn) | Revoke tức thì; token không lưu plaintext; CSRF gắn với session | Mỗi request tra DB; cần bảng `sessions` và cleanup | — |
| E. SSO/OIDC ngay trong v1 | Tập trung identity, MFA từ IdP | Chưa có IdP, chưa test được; spec đưa vào extension | Đưa thành extension có ADR riêng |

## Decision

- Browser flow dùng session server-side với cookie `lsft_session` (HttpOnly, SameSite=Lax, Secure theo
  config). Không lưu token trong `localStorage`/`sessionStorage`.
- CSRF: synchronizer token dẫn xuất từ session token và `SESSION_SECRET` (HMAC-SHA256, prefix `csrf:`).
  Frontend giữ token trong bộ nhớ module (`setCsrfToken`), nạp lại bằng `GET /auth/csrf` khi reload.
- Cả Origin check và CSRF token đều bắt buộc cho mutation; không dựa vào SameSite đơn lẻ.
- Đổi mật khẩu: revoke toàn bộ session của user, tạo session mới và trả CSRF mới.
- Khóa user hoặc reset mật khẩu: revoke toàn bộ session liên quan. Session của user bị khóa bị từ chối ở
  request kế tiếp.
- SSO/OIDC và MFA là extension: phải dùng authorization code + PKCE, kiểm issuer/audience/state/nonce;
  không tự viết OAuth provider (spec §9.1).
- JWT/API key cho machine-to-machine: extension, cần ADR riêng.

## Consequences and trade-offs

- Lợi ích: logout và khóa user có hiệu lực ngay; không có token nào để lộ ra JS; session token không
  lưu plaintext trong DB.
- Chi phí: một lần tra DB cho mỗi request; `last_seen_at` ghi tối đa mỗi 60 s để giảm write.
- Scale: trạng thái nằm trong DB nên nhiều replica dùng chung được; nhưng **rate limiter là in-memory**
  (`backend/app/core/rate_limit.py`), mỗi replica đếm riêng. Production nhiều replica phải thêm limiter ở
  gateway hoặc shared backend (đã ghi là limitation trong [bảo mật](../security.md)).
- Phụ thuộc cấu hình: `SESSION_SECRET` là khóa cho cả hash CSRF; đổi secret làm mọi session và CSRF token
  hết hiệu lực (xem [runbook rotate secret](../deployment.md#runbook-secret-rotation)).
- Client IP cho rate limit lấy từ `request.client.host`; khi đứng sau proxy phải cấu hình
  `FORWARDED_ALLOW_IPS` đúng, nếu không mọi user có thể chung một bucket.

## Migration and rollback

- Không có migration dữ liệu cho quyết định này (bảng `sessions`, `password_reset_tokens` đã có trong
  migration đầu tiên).
- Đổi `SESSION_SECRET` là thao tác có tác động: mọi người dùng phải đăng nhập lại. Lên lịch và thông báo.
- Nếu về sau chuyển sang SSO: thêm auth provider mới sau `AuthService`/`SessionRevoker`; session table
  có thể vẫn dùng cho phiên sau khi IdP xác thực. Cần ADR mới.

## References

- Spec §9.1 (Auth decision), §9.3 (Security baseline), §10.2 (Authentication)
- `backend/app/domains/auth/dependencies.py`, `backend/app/domains/auth/service.py`,
  `backend/app/domains/auth/router.py`, `backend/app/core/security.py`
- `frontend/src/api/client.ts`, `frontend/src/features/auth/api/auth-api.ts`
- Test: `backend/tests/api/test_auth_api.py` (ví dụ `test_csrf_origin_mismatch_on_authenticated_mutation`,
  `test_session_token_stored_hashed`, `test_change_password_rotates_session_and_revokes_others`)
- ADR liên quan: [ADR-0008](./0008-security-tenant-policy.md)
