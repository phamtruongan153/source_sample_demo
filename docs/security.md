# Bảo mật

> Trạng thái: đối chiếu với `backend/app/core/**`, `backend/app/domains/auth/**`, `backend/app/domains/roles/**`, `backend/app/domains/users/service.py`, `backend/app/domains/audit/service.py`, `frontend/nginx.conf`, `.github/workflows/ci.yml` ngày 2026-11-16. Nguồn yêu cầu: spec §9 (SEC-01..SEC-03).

Tài liệu này mô tả mô hình đe dọa, cơ chế xác thực, CSRF, RBAC, rate limit, audit, header bảo mật, quản lý secret và các khoảng trống đã biết. Nó không thay thế review bảo mật trước release (xem [Release security gate](#release-security-gate)).

## Contents

- [Phạm vi và mô hình đe dọa](#phạm-vi-và-mô-hình-đe-dọa)
- [Session và cookie](#session-và-cookie)
- [CSRF và Origin](#csrf-và-origin)
- [Mật khẩu và reset](#mật-khẩu-và-reset)
- [Rate limit](#rate-limit)
- [RBAC và escalation](#rbac-và-escalation)
- [Audit và redaction](#audit-và-redaction)
- [Header, body limit và CSP](#header-body-limit-và-csp)
- [Quản lý secret và cấu hình](#quản-lý-secret-và-cấu-hình)
- [Quét bảo mật trong CI](#quét-bảo-mật-trong-ci)
- [Khoảng trống đã biết](#khoảng-trống-đã-biết)
- [Release security gate](#release-security-gate)

## Phạm vi và mô hình đe dọa

Template là **single-tenant**. Không có isolation đa tenant trong core v1 (spec §9.2, [ADR 0008](adr/0008-security-tenant-policy.md)).

**Tài sản cần bảo vệ**

| Tài sản | Nơi lưu | Rủi ro chính |
|---|---|---|
| Mật khẩu người dùng | `users.password_hash` (Argon2id) | Lộ hash, brute force |
| Session token | Cookie phía browser; DB chỉ lưu SHA-256 | Đánh cắp, fixation |
| Token reset mật khẩu | `password_reset_tokens.token_hash` | Dùng lại, đoán |
| Cấu hình RBAC | `roles`, `permissions`, `role_permissions`, `user_roles` | Leo thang quyền |
| Nhật ký audit | `audit_logs` | Giả mạo, xóa, lộ PII |
| Secret vận hành | Env / Secret Manager (`SESSION_SECRET`, `DATABASE_URL`, SMTP) | Lộ qua repo, log, image |
| Dữ liệu nghiệp vụ mẫu | `sample_products` | Sửa đổi trái phép |

**Tác nhân**

| Tác nhân | Quyền mặc định |
|---|---|
| Anonymous | Gọi endpoint công khai: login, forgot/reset password, `/settings/public`, health |
| User đã đăng nhập | Quyền theo role (có thể rỗng) |
| Admin (`admin` system role) | Toàn bộ 13 permission |
| Operator (deploy, secret) | Truy cập Secret Manager, pipeline |
| Kẻ tấn công ngoài | Browser độc hại (CSRF), client tự động (brute force), mạng |

**Phân tích STRIDE (rút gọn)**

| Loại | Mối đe dọa | Biện pháp trong code | Trạng thái |
|---|---|---|---|
| Spoofing | Đánh cắp session cookie | HttpOnly, Secure (khi bật), SameSite=Lax, token 256 bit, idle và absolute timeout | Có |
| Spoofing | Giả mạo request từ site khác (CSRF) | CSRF token theo session + kiểm tra Origin | Có |
| Tampering | Sửa SKU/giá khi xung đột | Optimistic locking (`version`) | Có |
| Tampering | Sửa audit log | Không có endpoint ghi/sửa/xóa audit | Có (chưa có append-only ở DB) |
| Repudiation | Phủ nhận thao tác | Audit cùng transaction, có actor, request_id, outcome | Có |
| Information disclosure | Liệt kê e-mail qua reset | Forgot luôn 204; login dùng dummy hash để đồng nhất thời gian | Có |
| Information disclosure | Lộ stack trace, SQL, host nội bộ | Handler 500 chung, `details` không echo input | Có |
| Information disclosure | Lộ PII trong log | Redaction theo key, mask e-mail | Có, một phần (xem dưới) |
| DoS | Brute force login/reset | Rate limit theo IP và theo email | Có, chỉ một replica |
| DoS | Body quá lớn | `MAX_REQUEST_BYTES` = 1 MiB → 413 | Có |
| Elevation of privilege | User tự cấp quyền | Escalation rules, default deny | Có |
| Elevation of privilege | Lấy admin cuối cùng | `LAST_ADMIN`, `CANNOT_DISABLE_SELF` | Có |

## Session và cookie

Cơ chế (SEC-01): session server-side, token opaque, DB chỉ lưu hash.

| Thuộc tính | Giá trị |
|---|---|
| Tên cookie | `lsft_session` (`SESSION_COOKIE_NAME`) |
| `HttpOnly` | Bật |
| `SameSite` | `Lax` |
| `Secure` | Theo `COOKIE_SECURE`. **Mặc định trong code là `true`**; `.env.example` đặt `false` cho local HTTP |
| `Path` | `/` |
| `Max-Age` | `SESSION_MAX_HOURS × 3600` |
| Token | `secrets.token_urlsafe(32)`, khoảng 256 bit |
| Lưu trong DB | SHA-256 hex của token (`sessions.token_hash`) |

Vòng đời:

- **Đăng nhập**: luôn tạo session mới (chống fixation). Trả `csrf_token` trong body.
- **Idle timeout**: `SESSION_IDLE_MINUTES` (mặc định 30). `last_seen_at` chỉ được cập nhật tối đa mỗi 60 giây, để giảm ghi DB.
- **Absolute timeout**: `SESSION_MAX_HOURS` (mặc định 12), tính từ `expires_at` khi tạo.
- **Đăng xuất**: revoke session phía server (`revoked_at`) và xóa cookie.
- **Khóa tài khoản hoặc reset mật khẩu**: revoke **mọi** session của user.
- **Đổi mật khẩu**: revoke mọi session, cấp session mới và `csrf_token` mới.
- **Tài khoản bị khóa**: session còn lại bị từ chối ở lần request kế tiếp (`SESSION_EXPIRED`).
- Session không hợp lệ (không tồn tại, bị revoke, hết hạn, idle quá lâu, tài khoản không active) đều trả `401 SESSION_EXPIRED`, trừ khi không có cookie (`UNAUTHENTICATED`).

Frontend không lưu token trong localStorage. Cookie được gửi tự động với `credentials: "include"`.

## CSRF và Origin

Hai lớp, cả hai bắt buộc cho method không an toàn (`POST`, `PUT`, `PATCH`, `DELETE`):

1. **Synchronizer token**: `csrf_token = base64url(HMAC-SHA256(SESSION_SECRET, "csrf:" + session_token))`. Client gửi trong header `X-CSRF-Token`. Được trả về từ `POST /auth/login`, `POST /auth/change-password` và `GET /auth/csrf`. So sánh bằng `hmac.compare_digest`.
2. **Origin/Referer**: origin của request phải thuộc `allowed_origins` = origin của `APP_BASE_URL` ∪ `CORS_ORIGINS`. Nếu không có cả `Origin` lẫn `Referer` (client không phải browser) thì cho qua, nhưng với request đã xác thực vẫn cần token.

Thực thi:

- Với route có guard `get_principal`, CSRF được kiểm tra tự động. Thứ tự: xác thực session trước, rồi Origin, rồi token. Vì vậy request không có cookie nhận `401`, còn request có cookie nhưng thiếu token nhận `403 CSRF_INVALID`.
- Với endpoint công khai không có session (login, forgot-password, reset-password), dùng `require_trusted_origin`, chỉ kiểm tra Origin.

Lưu ý thiết kế: `POST /auth/login` không có CSRF token (chưa có session). Lớp bảo vệ ở đây là Origin check và SameSite=Lax. Đây là quyết định có chủ đích, và spec §9.1 yêu cầu không coi SameSite là biện pháp duy nhất.

CORS: chỉ bật khi `CORS_ORIGINS` không rỗng. `allow_credentials=True` với danh sách origin cụ thể, không dùng wildcard. Header cho phép: `content-type`, `x-csrf-token`, `x-request-id`.

## Mật khẩu và reset

**Hash (SEC-01)**

- Argon2id qua `argon2-cffi`, tham số mặc định của thư viện (`PasswordHasher()`). Không tự chế mật mã.
- Khi đăng nhập thành công, nếu tham số hash đã cũ, hệ thống tự rehash (`password_needs_rehash`, `auth/service.py`).
- Với e-mail không tồn tại, login vẫn chạy một lần verify với `DUMMY_PASSWORD_HASH` để thời gian phản hồi gần với trường hợp sai mật khẩu.
- Login sai, không tìm thấy e-mail, và tài khoản bị khóa đều trả `INVALID_CREDENTIALS` cùng message. Lý do thực sự chỉ ghi vào audit.

**Policy** (`core/security.py::password_policy_violations`, `ensure_password_policy`)

| Quy tắc | Giá trị |
|---|---|
| Độ dài tối thiểu | `PASSWORD_MIN_LENGTH`, mặc định 10 (cho phép 8–128) |
| Độ dài tối đa | 128 |
| Common password | Deny-list nhỏ, hiện 18 mục (ví dụ `password123`, `12345678`, `matkhau123`) |
| Đổi mật khẩu | Mật khẩu mới phải khác mật khẩu hiện tại (`PASSWORD_REUSED`) |

Deny-list chỉ là lớp tối thiểu. Spec khuyến nghị kiểm tra breached-password theo mức rủi ro của dự án, hiện chưa có.

**Reset mật khẩu**

1. `POST /auth/forgot-password` luôn trả 204, dù e-mail có tồn tại hay không. Không tạo token nếu tài khoản không tồn tại hoặc bị khóa.
2. Token: 256 bit, lưu SHA-256 (`password_reset_tokens.token_hash`). Hết hạn sau `PASSWORD_RESET_MINUTES` (mặc định 15).
3. Yêu cầu mới làm vô hiệu mọi token cũ của cùng user.
4. E-mail gửi **sau khi commit**. Link có dạng `APP_BASE_URL/reset-password?token=...`. Nếu gửi lỗi, chỉ log `password_reset_mail_failed`, response vẫn 204.
5. `POST /auth/reset-password` tiêu thụ token bằng một câu lệnh nguyên tử `UPDATE ... WHERE consumed_at IS NULL AND expires_at > now RETURNING`, nên một token không dùng được hai lần kể cả khi request đồng thời.
6. Sau khi đổi mật khẩu: revoke mọi session của user và ghi audit `auth.password_reset`.
7. Frontend xóa `token` khỏi địa chỉ và history ngay khi đọc (`window.history.replaceState`), để token không nằm trong lịch sử trình duyệt.

## Rate limit

Triển khai: `backend/app/core/rate_limit.py`, sliding window trong bộ nhớ process. Interface `RateLimiter` là điểm thay thế (seam) cho backend dùng chung.

| Key | Giới hạn mặc định | Endpoint |
|---|---|---|
| `login:{ip}:{email}` | 10 lần / 300 s (`LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_SECONDS`) | `POST /auth/login` |
| `login-ip:{ip}` | 50 lần / 300 s (= 5 × `LOGIN_RATE_LIMIT`) | `POST /auth/login` |
| `reset:{ip}:{email}` | 5 lần / 900 s (`RESET_RATE_LIMIT`, `RESET_RATE_WINDOW_SECONDS`) | `POST /auth/forgot-password` |
| `reset-ip:{ip}` | 20 lần / 900 s (= 4 × `RESET_RATE_LIMIT`) | `POST /auth/forgot-password` |
| `reset-consume:{ip}` | 20 lần / 900 s (= 4 × `RESET_RATE_LIMIT`) | `POST /auth/reset-password` |

Vượt giới hạn: `429 RATE_LIMITED` với header `Retry-After` (số giây còn lại).

Giới hạn quan trọng:

- **Chỉ đúng với một process**. Mỗi replica có bộ đếm riêng, nên với N replica, giới hạn thực tế gần như nhân N. Spec §9.3 yêu cầu production nhiều replica phải bổ sung rate limit ở gateway hoặc backend dùng chung. Chưa có triển khai nào trong repo.
- Client IP lấy từ `request.client.host`. Khi sau reverse proxy, Uvicorn chỉ áp dụng `X-Forwarded-For` cho các IP trong `FORWARDED_ALLOW_IPS`. Đặt `*` (như `compose.yml` dev và `compose.test.yml`) chỉ phù hợp môi trường không có client giả mạo header. Production phải giới hạn về IP của gateway.
- Môi trường test đặt `LOGIN_RATE_LIMIT=1000` để E2E đăng nhập nhiều lần. Giới hạn vẫn được kiểm thử ở API test. Không được dùng giá trị này cho staging hoặc production.

## RBAC và escalation

**Catalogue** (`backend/app/domains/roles/catalogue.py`, 13 mã, định dạng `resource:action`):

`users:read`, `users:create`, `users:update`, `users:disable`, `roles:read`, `roles:manage`, `audit:read`, `settings:read`, `settings:update`, `sample:read`, `sample:create`, `sample:update`, `sample:delete`.

**Nguyên tắc**

- **Default deny**: mọi router dùng `require_permission(...)`. Endpoint không có guard là endpoint công khai có chủ đích, và phải được liệt kê ở [api-standard](api-standard.md#endpoint-inventory).
- Permission được **tính từ DB ở mỗi request** (`permission_codes_for_user`). Thay đổi quyền có hiệu lực ngay, không cần đăng nhập lại.
- Admin chỉ gán được mã có trong catalogue. Không tạo mã mới qua API.
- Role hệ thống `admin` có toàn bộ permission, chỉ đọc qua API, và được đồng bộ lại mỗi lần `seed-system`.
- Role demo `editor`, `auditor`, `viewer` chỉ tạo bằng `seed-demo`, và lệnh này từ chối chạy ngoài `local`/`test`.

**Quy tắc leo thang quyền** (`roles/service.py`, `users/service.py`)

| Quy tắc | Mã lỗi | HTTP |
|---|---|---|
| Chỉ gán được permission mà actor đang có | `PRIVILEGE_ESCALATION` | 403 |
| Không được gỡ permission khỏi role mà actor không có | `PRIVILEGE_ESCALATION` | 403 |
| Chỉ gán được role có permission ⊆ permission của actor | `PRIVILEGE_ESCALATION` | 403 |
| Khóa user cần `users:disable` | `FORBIDDEN` | 403 |
| Không tự khóa chính mình | `CANNOT_DISABLE_SELF` | 409 |
| Không khóa hoặc gỡ admin cuối cùng đang active | `LAST_ADMIN` | 409 |
| Không sửa hoặc xóa role hệ thống | `SYSTEM_ROLE_PROTECTED` | 409 |
| Không xóa role đang gán cho user | `ROLE_IN_USE` | 409 |

Frontend ẩn menu và nút theo `permissions` từ `GET /auth/me`. Đây chỉ là **UX**. Route trực tiếp và API vẫn bị từ chối khi thiếu quyền (test: viewer không sửa được qua URL, E2E xác nhận 403).

Giới hạn: RBAC không có object-level scope. Nếu dự án cần phân quyền theo bản ghi hoặc tenant, phải bổ sung kiểm tra ownership trong service và test cross-tenant (spec §9.2).

## Audit và redaction

**Ghi audit**

- `AuditService.record(...)` được gọi **trong cùng transaction** với mutation. Nếu ghi audit lỗi, mutation bị rollback (có integration test).
- Ngoại lệ có chủ đích: đăng nhập thất bại được commit **trước** khi raise, để bản ghi `auth.login` failure còn lại.
- Mỗi bản ghi có: `actor_id`, `actor_email` (snapshot), `action`, `resource_type`, `resource_id`, `outcome` (`success` | `failure` | `denied`), `request_id`, `occurred_at`, `metadata_redacted`.

**Action đã ghi nhận** (theo code):

`auth.login`, `auth.logout`, `auth.password_reset_requested`, `auth.password_reset`, `auth.password_changed`, `user.created`, `user.updated`, `user.roles_updated`, `role.created`, `role.updated`, `role.permissions_updated`, `role.deleted`, `settings.updated`, `sample.product_created`, `sample.product_updated`, `sample.product_deleted`.

**Redaction**

- `redact_metadata` (`audit/service.py`) thay giá trị bằng `[REDACTED]` nếu **tên key** khớp `password|passwd|secret|token|authorization|cookie|session|csrf|api[_-]?key|hash` (không phân biệt hoa thường). Đệ quy qua dict và list.
- Logging dùng cùng nhóm key và thêm mask e-mail trong message (`core/logging.py`).
- Audit **không** mask e-mail trong `metadata`. Email nằm trong `actor_email` và trong snapshot có chủ đích. Đây là PII được giữ cho mục đích truy vết; retention chưa được định nghĩa (xem [database-standard](database-standard.md#chính-sách-dữ-liệu-và-retention)).

**Đọc audit**: `GET /audit-logs` và `GET /audit-logs/{id}`, cần `audit:read`. Không có `PATCH` hay `DELETE` (trả 405).

## Header, body limit và CSP

**API** (`core/middleware.py::SecurityHeadersMiddleware`):

| Header | Giá trị |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` (trang docs dùng CSP riêng) |
| `Strict-Transport-Security` | Chỉ khi `APP_BASE_URL` bắt đầu bằng `https://` |
| `Cache-Control` | `no-store` (mặc định cho response API) |

**Body limit**: `BodySizeLimitMiddleware` từ chối body vượt `MAX_REQUEST_BYTES` (mặc định 1 048 576) với `413 PAYLOAD_TOO_LARGE`, kể cả khi body không khai báo `Content-Length`.

Gateway nginx (`infrastructure/nginx/gateway.conf.template`) đặt `client_max_body_size 1m`, khớp với `MAX_REQUEST_BYTES`; khi đổi một giá trị phải đổi cả hai.

**Frontend** (`frontend/nginx.conf`):

```text
Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline';
  script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
```

Kèm `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Asset có hash được cache `immutable`. `style-src` cho phép `'unsafe-inline'` vì Tailwind/Radix; đây là nới lỏng có chủ đích cần ghi nhận khi review.

## Quản lý secret và cấu hình

| Quy tắc | Thực thi |
|---|---|
| Chỉ `core/config.py` đọc env | Quy ước và `AGENTS.md`. Ngoại lệ: `app/cli.py` đọc `BOOTSTRAP_ADMIN_PASSWORD` trực tiếp (xem [configuration](configuration.md#ngoại-lệ-đã-biết)) |
| `.env` không commit | `.gitignore` loại `.env`, `.env.*`, trừ `.env.example` |
| `.env.example` chỉ có placeholder | Giá trị `CHANGE_ME`. Fail-fast khi deploy |
| Secret sinh ngẫu nhiên khi setup local | `scripts/setup-local.sh`: `openssl rand` cho `POSTGRES_PASSWORD` và `SESSION_SECRET`; không ghi đè `.env` có sẵn |
| Mật khẩu admin đầu tiên | `bootstrap-admin` đọc từ `BOOTSTRAP_ADMIN_PASSWORD` hoặc prompt. Không có mật khẩu mặc định |
| Secret production | Secret Manager, gắn vào runtime (spec §14.1) |
| Biến `VITE_*` | Public, bundle vào JS. Không đặt secret |
| Secret test | `compose.test.yml` có giá trị rõ ràng là test-only, chỉ dùng cho stack test cô lập |

**Fail-fast** khi `APP_ENV` là `staging` hoặc `production` (`core/config.py`): `SESSION_SECRET` là placeholder hoặc dưới 32 ký tự; `DATABASE_URL` chứa `CHANGE_ME`; `COOKIE_SECURE=false`; `APP_BASE_URL` không phải https; `MAIL_PROVIDER` là `console` hoặc `memory`. Danh sách đầy đủ: [configuration](configuration.md#fail-fast-rules).

## Quét bảo mật trong CI

Job `security` trong `.github/workflows/ci.yml`:

| Kiểm tra | Công cụ | Điều kiện fail |
|---|---|---|
| Secret trong repo | `gitleaks/gitleaks-action@v2` | Phát hiện secret |
| Dependency Python | `pip-audit` trên `uv export --frozen` | Có lỗ hổng theo báo cáo pip-audit |
| Dependency Node | `pnpm audit --prod --audit-level high` | Mức high trở lên |
| Container | Build target `runtime` rồi Trivy, `severity: CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: 1` | Critical hoặc high có bản vá |

Container runtime backend chạy với `USER app` (không root), có HEALTHCHECK trên `/health/live`. Frontend runtime là Nginx tĩnh.

**Chưa có trong CI**: SAST (spec §9.3 yêu cầu). Không thấy công cụ SAST nào trong workflow. Các bước `pip-audit` và Trivy đã cấu hình, nhưng chưa có bằng chứng chạy trên CI thật (xem [testing-standard](testing-standard.md#release-acceptance-matrix)).

## Khoảng trống đã biết

| Khoảng trống | Tác động | Hướng xử lý |
|---|---|---|
| MFA và SSO chưa có | Admin dựa vào mật khẩu. Spec khuyến nghị MFA cho admin trước production có dữ liệu nhạy cảm | Extension qua IdP (OIDC authorization code + PKCE) hoặc MFA; cần ADR |
| Rate limit trong bộ nhớ | Không bảo vệ đúng khi nhiều replica | Gateway limit hoặc backend dùng chung qua `RateLimiter` |
| Không có invite flow | Admin đặt mật khẩu ban đầu cho user | Extension |
| Không có SAST trong CI | Thiếu quét mã nguồn tự động | Thêm công cụ SAST đã được duyệt |
| Deny-list mật khẩu nhỏ | Không chặn được mật khẩu bị rò rỉ | Tích hợp kiểm tra breached-password theo rủi ro |
| Không có job dọn session và token reset | Bảng tăng trưởng, token cũ còn trong DB (đã hash) | Job định kỳ có khóa chống chạy trùng |
| Audit chưa có retention và chưa append-only ở DB | Chưa có chính sách giữ và xóa | Quyết định của chủ dự án; cân nhắc quyền ghi tách biệt |
| Actions GitHub chưa pin SHA | Rủi ro chuỗi cung ứng | Pin SHA theo chính sách công ty (TODO đã ghi nhận) |
| Mailpit dùng tag `latest` | Chỉ local, không ảnh hưởng production | Pin version khi cần |

## Release security gate

Theo spec §9.3 (SEC-03), trước release:

- Không có secret bị lộ trong repo, log hoặc image.
- Không có lỗ hổng critical/high đã có bản vá trong đường chạy runtime.
- Test authorization và authentication đều pass. Không skip test bảo mật.
- Review auth và authorization trước release, có ghi nhận người review.
- Ngoại lệ phải có **owner, biện pháp giảm thiểu, deadline và phê duyệt** bằng văn bản.

Bằng chứng cho từng mục nằm trong [testing-standard](testing-standard.md#release-acceptance-matrix) (AC-04, AC-09).

## Liên quan

- [Configuration](configuration.md) — biến môi trường và fail-fast
- [API standard](api-standard.md) — error code, endpoint inventory
- [Backend standard](backend-standard.md) — logging, redaction
- [Database standard](database-standard.md) — token hash, audit schema
- [Deployment](deployment.md) — Secret Manager, IAM, rollback
- [ADR 0008 security/tenant policy](adr/0008-security-tenant-policy.md)
