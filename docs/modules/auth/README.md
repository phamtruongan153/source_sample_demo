# Module Auth (đăng nhập, session, CSRF, đặt lại mật khẩu)

| Trường | Giá trị |
|---|---|
| Domain path | `backend/app/domains/auth/`, `frontend/src/features/auth/` |
| Trạng thái | Implemented; test API/unit/E2E đã chạy xanh local (2026-11-16) |
| Owner | BE Owner (session/CSRF), FE Owner (màn hình) |
| ADR liên quan | [ADR-0003](../../adr/0003-session-vs-jwt-sso.md), [ADR-0008](../../adr/0008-security-tenant-policy.md) |
| Cập nhật lần cuối | 2026-11-16 |

## 1. Mục tiêu

Xác thực người dùng bằng email/mật khẩu, cấp phiên làm việc an toàn cho browser (cookie HttpOnly + CSRF
synchronizer token), thu hồi phiên khi logout/khóa/đổi mật khẩu, và cho phép đặt lại mật khẩu qua email.

## 2. Phạm vi và ngoài phạm vi

| Trong phạm vi | Ngoài phạm vi (extension) |
|---|---|
| Login/logout, session server-side, idle + absolute timeout | MFA, SSO/OIDC (cần ADR + IdP thật) |
| CSRF token + Origin check cho mutation | Invite flow (admin đặt mật khẩu ban đầu) |
| Forgot/reset password qua email, token một lần | Public signup (không có) |
| Đổi mật khẩu (revoke các session khác) | Machine-to-machine token/API key |
| Rate limit login và reset (in-memory) | Rate limit phân tán (cần gateway/shared store) |

## 3. Use cases

| ID | Tác nhân | Mô tả | Permission |
|---|---|---|---|
| UC-01 | Người dùng khách | Đăng nhập bằng email + mật khẩu | Public (rate limit + Origin) |
| UC-02 | Người dùng đã đăng nhập | Xem hồ sơ và permission hiệu lực (`GET /auth/me`) | Session |
| UC-03 | Người dùng đã đăng nhập | Đăng xuất, thu hồi session hiện tại | Session + CSRF |
| UC-04 | Người dùng đã đăng nhập | Đổi mật khẩu; mọi session khác bị revoke | Session + CSRF |
| UC-05 | Người quên mật khẩu | Yêu cầu link đặt lại (luôn nhận 204) | Public + Origin + rate limit |
| UC-06 | Người nhận email | Đặt mật khẩu mới bằng token một lần | Public + Origin + rate limit |

## 4. Business rules

| ID | Rule | Vi phạm trả về |
|---|---|---|
| BR-01 | Login sai email, sai mật khẩu, hoặc tài khoản bị khóa đều trả cùng thông điệp chung | 401 `INVALID_CREDENTIALS` |
| BR-02 | Email không tồn tại vẫn so hash bằng dummy hash để thời gian phản hồi đồng đều | (không lộ) |
| BR-03 | Mỗi lần login tạo session mới; token 256-bit; DB chỉ lưu SHA-256 | — |
| BR-04 | Session hết hạn khi vượt `SESSION_IDLE_MINUTES` (mặc định 30) không hoạt động hoặc `SESSION_MAX_HOURS` (mặc định 12) | 401 `SESSION_EXPIRED` / `UNAUTHENTICATED` |
| BR-05 | `last_seen_at` chỉ cập nhật tối đa mỗi 60 s | — |
| BR-06 | Mutation xác thực cần header `X-CSRF-Token` hợp lệ và Origin/Referer thuộc `allowed_origins` | 403 `CSRF_INVALID` / `CSRF_ORIGIN_MISMATCH` |
| BR-07 | Endpoint công khai thay đổi trạng thái (login, forgot, reset) kiểm Origin | 403 `CSRF_ORIGIN_MISMATCH` |
| BR-08 | Logout revoke session phía server và xóa cookie | 204 |
| BR-09 | Đổi mật khẩu: kiểm mật khẩu hiện tại; revoke **toàn bộ** session; tạo session mới; trả CSRF mới | 400 `INVALID_CURRENT_PASSWORD`, `PASSWORD_REUSED`, `WEAK_PASSWORD` |
| BR-10 | Forgot password luôn trả 204, không lộ email tồn tại | 204 |
| BR-11 | Reset token: hash lưu DB, hết hạn sau `PASSWORD_RESET_MINUTES` (mặc định 15), dùng một lần (UPDATE nguyên tử có `consumed_at IS NULL AND expires_at > now`) | 400 `INVALID_RESET_TOKEN` |
| BR-12 | Yêu cầu reset mới vô hiệu hóa token cũ | 400 `INVALID_RESET_TOKEN` |
| BR-13 | Email reset được gửi **sau** khi commit DB | — |
| BR-14 | Password: Argon2id; tối thiểu `PASSWORD_MIN_LENGTH` (10), tối đa 128; có deny-list mật khẩu phổ biến; rehash khi login nếu tham số thay đổi | 422 / `WEAK_PASSWORD` |
| BR-15 | Login rate limit: 10 lần/300 s theo IP+email; 50 lần/300 s theo IP (= 5 × `LOGIN_RATE_LIMIT`) | 429 + `Retry-After` |
| BR-16 | Reset rate limit: 5 lần/900 s theo IP+email; 20 lần/900 s theo IP (= 4 × `RESET_RATE_LIMIT`); consume 20/900 s theo IP | 429 + `Retry-After` |

Lưu ý: giá trị rate limit trong BR-15/BR-16 được suy ra từ `Settings` và `auth/service.py`; đã kiểm tra trong code.

## 5. Permissions

Auth không có permission riêng. Endpoint yêu cầu đăng nhập dùng `CurrentPrincipal` (`get_principal`).
`GET /auth/me` trả `permissions` để frontend ẩn menu (UX only; backend luôn kiểm lại).

## 6. Schema / ERD

Bảng `sessions` (`token_hash` unique, `user_id` index, `created_at`, `last_seen_at`, `expires_at` index,
`revoked_at`) và `password_reset_tokens` (`token_hash` unique, `user_id`, `expires_at`, `consumed_at`).
Migration: `backend/migrations/versions/20261116_0001_initial_schema.py`.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
```

## 7. API

Path tương đối với `/api/v1`. Router: `backend/app/domains/auth/router.py`.

| Method | Path | Auth | CSRF/Origin | Thành công | Lỗi chính |
|---|---|---|---|---|---|
| POST | `/auth/login` | Public | Origin | 200 `LoginResponse` + cookie | 401 `INVALID_CREDENTIALS`, 422, 429, 403 `CSRF_ORIGIN_MISMATCH` |
| GET | `/auth/me` | Session | — | 200 `MeRead` | 401 |
| GET | `/auth/csrf` | Session | — | 200 `CsrfResponse` | 401 |
| POST | `/auth/logout` | Session | CSRF + Origin | 204, xóa cookie | 401, 403 `CSRF_INVALID` |
| POST | `/auth/forgot-password` | Public | Origin | 204 | 422, 429, 403 |
| POST | `/auth/reset-password` | Public | Origin | 204 | 400 `INVALID_RESET_TOKEN`, 400 `PASSWORD_REUSED`, 422, 429 |
| POST | `/auth/change-password` | Session | CSRF + Origin | 200 `CsrfResponse` + cookie mới | 400 `INVALID_CURRENT_PASSWORD`, 401, 403 |

Mẫu body (đúng schema trong `auth/schemas.py`):

```json
{ "email": "admin@example.com", "password": "••••••••••" }
```

Header bắt buộc cho mutation: `X-CSRF-Token: <csrf_token>` và `Origin: <APP_BASE_URL origin>` (browser gửi tự động).

Mẫu lỗi (theo error contract chung):

```json
{ "error": { "code": "INVALID_CREDENTIALS", "message": "...", "details": [] } }
```

Không ghi cụ thể HTTP status của `INVALID_RESET_TOKEN` ngoài 400 đã thấy trong test.

## 8. UI states

| Route | Loading | Empty | Error | Forbidden | Success |
|---|---|---|---|---|---|
| `/login` | Nút submit `loading` | — | `role="alert"` với thông điệp chung | — | Chuyển tới `redirect` đã kiểm (`safeRedirect`) |
| `/forgot-password` | Nút loading | — | Lỗi mạng/429 | — | Thông báo chung (không lộ email tồn tại) |
| `/reset-password?token=` | Nút loading | Thiếu token → thông báo | Token sai/hết hạn | — | Về `/login` |
| `/profile` | Nút loading | — | Lỗi server đã map | — | Toast; session mới sau đổi mật khẩu |

Frontend: sau `GET /auth/me` thành công, `fetchSession` gọi `GET /auth/csrf` và lưu token trong bộ nhớ. Token
không ghi vào `localStorage`. Route `/reset-password` xóa token khỏi history (theo mô tả trong docs-brief; xem
`frontend/src/features/auth/`).

## 9. Error cases

| Mã lỗi | HTTP | Khi nào | Hiển thị |
|---|---|---|---|
| `INVALID_CREDENTIALS` | 401 | Sai email/mật khẩu/bị khóa | "Email hoặc mật khẩu không đúng." |
| `UNAUTHENTICATED` | 401 | Thiếu cookie | Chuyển tới `/login` |
| `SESSION_EXPIRED` | 401 | Hết idle/absolute hoặc đã revoke | "Phiên đăng nhập đã hết hạn…" |
| `CSRF_INVALID` | 403 | Thiếu/sai `X-CSRF-Token` | "Phiên làm việc không hợp lệ, vui lòng tải lại trang." |
| `CSRF_ORIGIN_MISMATCH` | 403 | Origin/Referer không thuộc `allowed_origins` | Thông điệp lỗi chung |
| `INVALID_RESET_TOKEN` | 400 | Token sai, hết hạn, đã dùng, hoặc đã bị thay | Yêu cầu link mới |
| `PASSWORD_REUSED` | 400 | Mật khẩu mới trùng mật khẩu cũ | Thông báo trên field |
| `INVALID_CURRENT_PASSWORD` | 400 | Đổi mật khẩu sai mật khẩu hiện tại | Thông báo trên field |
| `WEAK_PASSWORD` | 422/400 | Không đạt policy | Thông báo trên field |
| `RATE_LIMITED` | 429 | Vượt ngưỡng | "Bạn thao tác quá nhanh…" kèm `Retry-After` |

## 10. Tests

| Lớp | File | Tên test / mục |
|---|---|---|
| API | `backend/tests/api/test_auth_api.py` | `test_login_success_sets_httponly_cookie_and_returns_permissions` |
| API | cùng file | `test_login_wrong_password_is_generic_401_and_audited` |
| API | cùng file | `test_login_disabled_user_rejected`, `test_disabled_user_existing_session_rejected` |
| API | cùng file | `test_login_validation_error_contract`, `test_login_rejects_untrusted_origin` |
| API | cùng file | `test_me_requires_session`, `test_me_and_csrf_endpoints` |
| API | cùng file | `test_logout_requires_csrf_then_revokes_session`, `test_csrf_origin_mismatch_on_authenticated_mutation` |
| API | cùng file | `test_idle_and_absolute_expiry`, `test_session_token_stored_hashed` |
| API | cùng file | `test_forgot_password_is_generic_and_reset_flow_works` (gồm dùng lại token → `INVALID_RESET_TOKEN`) |
| API | cùng file | `test_reset_token_expired`, `test_new_reset_request_invalidates_previous_token` |
| API | cùng file | `test_change_password_rotates_session_and_revokes_others` (gồm `PASSWORD_REUSED`) |
| API | cùng file | `test_login_rate_limited_with_retry_after` |
| Unit | `backend/tests/unit/test_core_unit.py` | `test_password_hash_roundtrip_uses_argon2id`, `test_password_policy`, `test_token_hash_and_csrf_are_deterministic_and_secret_bound`, `test_rate_limiter_window` |
| E2E | `frontend/e2e/auth.spec.ts` | `rejects wrong credentials with a generic message`; `redirects to the requested page after login and logs out @mobile`; `an expired session sends the user back to login` |
| FE unit | `frontend/src/features/auth/components/login-form.test.tsx` | 4 test: đăng nhập và lưu identity, thông báo chung, validate trước khi gọi API, `hasPermission` |

## 11. Acceptance criteria

Theo spec §10.2: login đúng/sai, inactive, expired/revoked session, logout, CSRF missing, reset token
expired/reused, change password, session revocation.

- [x] Login đúng/sai, inactive → `test_login_*` ở trên
- [x] Session expired/revoked → `test_idle_and_absolute_expiry`, `test_disabled_user_existing_session_rejected`, E2E expired session
- [x] Logout → `test_logout_requires_csrf_then_revokes_session`, E2E redirect + logout
- [x] CSRF missing/sai → `test_csrf_origin_mismatch_on_authenticated_mutation` (origin); thiếu token được kiểm trong `get_principal` — **chưa có test riêng chỉ cho trường hợp thiếu `X-CSRF-Token` với Origin đúng**; cần bổ sung
- [x] Reset expired/reused → `test_reset_token_expired`, `test_forgot_password_is_generic_and_reset_flow_works`
- [x] Change password → `test_change_password_rotates_session_and_revokes_others`
- [x] Rate limit → `test_login_rate_limited_with_retry_after`

## 12. ADR liên quan

- [ADR-0003 Session vs JWT/SSO](../../adr/0003-session-vs-jwt-sso.md)
- [ADR-0008 Security/tenant policy](../../adr/0008-security-tenant-policy.md)

## Giới hạn đã biết

- Rate limiter in-memory: nhiều replica không chia sẻ bộ đếm (xem [bảo mật](../../security.md)).
- Không có MFA; SSO là extension.
- Chưa có invite flow; admin đặt mật khẩu ban đầu.
