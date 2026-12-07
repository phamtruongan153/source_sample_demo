# Cấu hình

> Trạng thái: đối chiếu với `backend/app/core/config.py` (class `Settings`), `.env.example`, `compose.yml`, `compose.test.yml`, `backend/app/cli.py`, `backend/tests/conftest.py`, `frontend/playwright.config.ts`, `frontend/e2e/support.ts` ngày 2026-11-16.

Tài liệu này liệt kê mọi biến môi trường mà code đọc, giá trị mặc định, ràng buộc và việc nên làm với secret. Nguyên tắc: giá trị cấu hình đi qua `Settings`; giá trị được phép thay đổi lúc chạy nằm trong bảng `system_settings` (xem [Runtime settings](#runtime-settings-khác-với-env)).

## Contents

- [Cách đọc bảng](#cách-đọc-bảng)
- [Biến backend (Settings)](#biến-backend-settings)
- [Biến Docker Compose và frontend](#biến-docker-compose-và-frontend)
- [Biến CLI, test và E2E](#biến-cli-test-và-e2e)
- [Ma trận môi trường](#ma-trận-môi-trường)
- [Fail-fast rules](#fail-fast-rules)
- [Runtime settings khác với env](#runtime-settings-khác-với-env)
- [Ngoại lệ đã biết](#ngoại-lệ-đã-biết)
- [Mẫu `.env` tối thiểu](#mẫu-env-tối-thiểu)

## Cách đọc bảng

- **Tên**: tên biến môi trường. `Settings` không phân biệt hoa thường, nên `cookie_secure` đọc từ `COOKIE_SECURE`.
- **Bắt buộc**: không có giá trị mặc định, thiếu là app không khởi động.
- **Secret**: không được commit, log hoặc đưa vào bundle frontend.
- Kiểu list (`CORS_ORIGINS`) nhận JSON (`["https://a.example"]`) hoặc danh sách cách nhau bằng dấu phẩy.

## Biến backend (Settings)

Nguồn: `backend/app/core/config.py`. Đây là danh sách đầy đủ các field của `Settings`.

### Ứng dụng và database

| Tên | Bắt buộc | Mặc định | Ràng buộc | Secret | Mô tả |
|---|---|---|---|---|---|
| `APP_NAME` | Không | `liftsoft-project` | — | Không | Tên dịch vụ trong log và tiêu đề OpenAPI |
| `APP_ENV` | Không | `local` | `local`, `test`, `development`, `staging`, `production` | Không | Môi trường, điều khiển fail-fast, docs, mail provider |
| `APP_BASE_URL` | Không | `http://localhost:8080` | URL đầy đủ | Không | Origin công khai; dùng cho CSRF Origin, link reset mật khẩu, HSTS |
| `DATABASE_URL` | **Có** | — | `postgresql+asyncpg://...` | **Có** | Chuỗi kết nối PostgreSQL. Không được chứa `CHANGE_ME` ở staging/production |
| `DB_POOL_SIZE` | Không | `5` | 1–50 | Không | Số connection giữ trong pool |
| `DB_MAX_OVERFLOW` | Không | `5` | 0–50 | Không | Số connection vượt thêm khi cần |

### Session và cookie

| Tên | Bắt buộc | Mặc định | Ràng buộc | Secret | Mô tả |
|---|---|---|---|---|---|
| `SESSION_SECRET` | **Có** | — | Ở staging/production: không placeholder, ≥ 32 ký tự | **Có** | Khóa HMAC cho CSRF token. Đổi giá trị làm vô hiệu mọi CSRF token hiện có |
| `SESSION_COOKIE_NAME` | Không | `lsft_session` | — | Không | Tên cookie session |
| `SESSION_IDLE_MINUTES` | Không | `30` | 5–1440 | Không | Timeout khi không hoạt động |
| `SESSION_MAX_HOURS` | Không | `12` | 1–168 | Không | Thời gian sống tối đa của session, cũng là `Max-Age` cookie |
| `COOKIE_SECURE` | Không | **`true`** | bool | Không | Cờ `Secure` của cookie. Phải `false` khi chạy HTTP local. **Mặc định trong code là `true`**, còn `.env.example` đặt `false` |

### Mật khẩu và rate limit

| Tên | Bắt buộc | Mặc định | Ràng buộc | Secret | Mô tả |
|---|---|---|---|---|---|
| `PASSWORD_MIN_LENGTH` | Không | `10` | 8–128 | Không | Độ dài tối thiểu của mật khẩu |
| `PASSWORD_RESET_MINUTES` | Không | `15` | 5–120 | Không | Thời hạn token reset |
| `LOGIN_RATE_LIMIT` | Không | `10` | ≥ 1 | Không | Số lần login trong cửa sổ, theo IP+email. Giới hạn theo IP là 5 lần giá trị này |
| `LOGIN_RATE_WINDOW_SECONDS` | Không | `300` | ≥ 1 | Không | Độ dài cửa sổ login |
| `RESET_RATE_LIMIT` | Không | `5` | ≥ 1 | Không | Số lần yêu cầu reset trong cửa sổ, theo IP+email |
| `RESET_RATE_WINDOW_SECONDS` | Không | `900` | ≥ 1 | Không | Độ dài cửa sổ reset |

Chi tiết các key rate limit và giới hạn multi-replica: [security](security.md#rate-limit).

### Logging, CORS, request và docs

| Tên | Bắt buộc | Mặc định | Ràng buộc | Secret | Mô tả |
|---|---|---|---|---|---|
| `LOG_LEVEL` | Không | `INFO` | Chuỗi level Python | Không | Mức log |
| `CORS_ORIGINS` | Không | `[]` | JSON list hoặc chuỗi phân cách dấu phẩy | Không | Origin được phép cross-origin (có credentials). Cũng nằm trong `allowed_origins` của CSRF |
| `MAX_REQUEST_BYTES` | Không | `1048576` | ≥ 1024 | Không | Giới hạn body, vượt quá trả 413 |
| `DOCS_ENABLED` | Không | *(không đặt)* | bool | Không | Ghi đè bật/tắt `/api/v1/docs`. Không đặt thì theo `APP_ENV` (bật ở `local`, `test`, `development`) |

### Mail

| Tên | Bắt buộc | Mặc định | Ràng buộc | Secret | Mô tả |
|---|---|---|---|---|---|
| `MAIL_PROVIDER` | Không | `console` | `console`, `smtp`, `memory` | Không | Provider gửi mail. `console` chỉ dùng local/test/development. `memory` dùng cho test |
| `MAIL_FROM` | Không | `no-reply@example.com` | — | Không | Địa chỉ người gửi |
| `SMTP_HOST` | Không | `mailpit` | — | Không | Máy chủ SMTP |
| `SMTP_PORT` | Không | `1025` | — | Không | Cổng SMTP |
| `SMTP_USERNAME` | Không | *(không đặt)* | — | Không | Tài khoản SMTP |
| `SMTP_PASSWORD` | Không | *(không đặt)* | — | **Có** | Mật khẩu SMTP. Lấy từ Secret Manager ở cloud |
| `SMTP_USE_TLS` | Không | `false` | bool | Không | Bật TLS khi kết nối SMTP |

Lưu ý: spec §12 có ví dụ `MAIL_PROVIDER=local`, nhưng code không chấp nhận giá trị này. Giá trị hợp lệ là `console`, `smtp`, `memory`. `.env.example` đặt `smtp` (Mailpit).

## Biến Docker Compose và frontend

Đọc bởi `compose.yml` (interpolation), `.env.example` và Vite. Các biến `POSTGRES_*` không do `Settings` đọc.

| Tên | Bắt buộc | Mặc định | Secret | Dùng ở | Mô tả |
|---|---|---|---|---|---|
| `COMPOSE_PROJECT_NAME` | Không | `liftsoft-project` | Không | `compose.yml`, `Makefile` | Tên project Compose. Stack test dùng `<name>-test` |
| `POSTGRES_USER` | Không | `app` | Không | `db` container | Role PostgreSQL |
| `POSTGRES_PASSWORD` | **Có** (compose báo lỗi nếu thiếu) | — | **Có** | `db` container, dựng `DATABASE_URL` | Mật khẩu DB. `make setup` sinh ngẫu nhiên |
| `POSTGRES_DB` | Không | `app` | Không | `db` container | Tên database |
| `VITE_API_BASE_PATH` | Không | `/api/v1` | Không (public) | Frontend build/dev | Đường dẫn API. Public, nằm trong bundle |

`compose.yml` dựng `DATABASE_URL` cho service API từ `POSTGRES_*`, nên `.env` chỉ cần lưu mật khẩu một lần. Các biến `SESSION_SECRET`, `SESSION_IDLE_MINUTES`, `SESSION_MAX_HOURS`, `COOKIE_SECURE`, `CORS_ORIGINS`, `LOG_LEVEL`, `MAIL_*`, `SMTP_*`, `APP_NAME`, `APP_ENV`, `APP_BASE_URL` được truyền từ `.env` qua `x-api-env` với mặc định tương tự bảng trên.

`VITE_*` được đóng gói vào JS. **Không** đặt secret vào đây.

## Biến CLI, test và E2E

| Tên | Đọc bởi | Bắt buộc | Mặc định | Secret | Mô tả |
|---|---|---|---|---|---|
| `BOOTSTRAP_ADMIN_PASSWORD` | `Settings.bootstrap_admin_password`, dùng bởi `app.cli bootstrap-admin` | Không (nếu không có thì prompt) | — | **Có** | Mật khẩu admin đầu tiên. Phải qua policy mật khẩu |
| `TEST_DATABASE_URL` | `backend/tests/conftest.py` | Không | `postgresql+asyncpg://$USER@localhost:5432/lift_one_test` | Có thể | Database test thật. Trong compose: trỏ tới service `db` |
| `E2E_BASE_URL` | `frontend/playwright.config.ts` | Không | `http://localhost:8080` | Không | Origin của stack đang test (`make e2e` đặt `http://localhost:18080`) |
| `E2E_ADMIN_EMAIL` | `frontend/e2e/support.ts`, compose test | Không | `admin@example.com` | Không | Email admin bootstrap của stack test |
| `E2E_ADMIN_PASSWORD` | `frontend/e2e/support.ts` | **Có** khi chạy E2E | — | **Có** | Mật khẩu admin bootstrap. Thiếu thì test báo lỗi ngay |
| `PW_CHANNEL` | `frontend/playwright.config.ts` | Không | Chromium do Playwright quản lý | Không | Dùng trình duyệt đã cài, ví dụ `chrome` |
| `BOOTSTRAP_ADMIN_PASSWORD` (compose test) | `compose.test.yml` | Không | Lấy từ `E2E_ADMIN_PASSWORD` | Có | Được truyền vào lệnh `bootstrap-admin` trong service `migrate` |

Stack test (`compose.test.yml`) đặt sẵn các giá trị chỉ dùng cho test: `APP_ENV=test`, `DATABASE_URL` và `SESSION_SECRET` rõ ràng, `MAIL_PROVIDER=console`, `LOGIN_RATE_LIMIT=1000`. Các giá trị này không được dùng ở bất kỳ môi trường nào khác.

## Ma trận môi trường

Spec §12 định nghĩa năm môi trường. Bảng dưới ghi thêm hành vi mà code áp dụng.

| Môi trường | `APP_ENV` | Database | Mail | Docs API | Cookie `Secure` | Dữ liệu | Ghi chú |
|---|---|---|---|---|---|---|---|
| Local | `local` | Compose PostgreSQL | `console` hoặc `smtp` (Mailpit) | Bật | `false` (đặt trong `.env`) | Demo được | `seed-demo` được phép |
| Test | `test` | DB test cô lập (tmpfs) | `console` hoặc `memory` | Bật | `false` | Fixture deterministic | Không dùng production secret hay mạng |
| Development | `development` | DB riêng | `smtp` hoặc `console` (`console` được phép ở môi trường này) | Bật | Theo cấu hình | Tùy | Integration branch hoặc preview |
| Staging | `staging` | DB riêng | `smtp` thật | Tắt (trừ khi `DOCS_ENABLED=true`) | `true`, bắt buộc | Sanitized | Fail-fast bật |
| Production | `production` | Cloud SQL, DB riêng | `smtp` thật | Tắt | `true`, bắt buộc | Thật | Fail-fast bật; secret từ Secret Manager |

Quy tắc chung (spec §12): mỗi môi trường có service identity riêng; staging không đọc dữ liệu hay secret production.

## Fail-fast rules

Khi `APP_ENV` là `staging` hoặc `production`, `Settings` (validator `_fail_fast_on_insecure_deploy`) từ chối khởi động và liệt kê tất cả vi phạm cùng lúc:

| Điều kiện vi phạm | Thông báo |
|---|---|
| `SESSION_SECRET` là placeholder (`""`, `CHANGE_ME`, `changeme`, `secret`, `password`) | `SESSION_SECRET is a placeholder` |
| `SESSION_SECRET` ngắn hơn 32 ký tự | `SESSION_SECRET must be at least 32 characters` |
| `DATABASE_URL` chứa `CHANGE_ME` | `DATABASE_URL contains a placeholder` |
| `COOKIE_SECURE=false` | `COOKIE_SECURE must be true` |
| `APP_BASE_URL` không bắt đầu bằng `https://` | `APP_BASE_URL must use https` |
| `MAIL_PROVIDER` là `console` hoặc `memory` | `MAIL_PROVIDER must be a real provider` |

Ngoài validator, các ràng buộc kiểu và khoảng giá trị (ví dụ `DB_POOL_SIZE` 1–50) được pydantic kiểm tra ở mọi môi trường.

Quy tắc kiểm tra cấu hình khi triển khai:

- Không được tắt fail-fast bằng cách đổi `APP_ENV` sang `local` hoặc `test` trên môi trường thật. Đó là lỗi cấu hình nghiêm trọng.
- `console` mail provider cũng bị từ chối ở hàm `build_mail_sender` nếu `APP_ENV` không thuộc local/test/development.

## Runtime settings khác với env

Có hai loại cấu hình, tách bạch:

| | Env (`Settings`) | Runtime (`system_settings`) |
|---|---|---|
| Ví dụ | `DATABASE_URL`, `SESSION_SECRET`, `COOKIE_SECURE` | `display_name`, `default_timezone`, `default_locale` |
| Thay đổi bằng | Sửa env hoặc Secret Manager, restart | `PATCH /api/v1/settings/{key}` (quyền `settings:update`) |
| Lưu ở | Môi trường process | Bảng `system_settings` (`value_json`) |
| Bí mật | Có thể | **Không bao giờ**. Registry chỉ cho phép key có sẵn |
| Kiểm soát | Fail-fast | Validate theo `TypeAdapter` của từng key |

Registry (`backend/app/domains/settings/registry.py`):

| Key | Kiểu | Mặc định | Public |
|---|---|---|---|
| `display_name` | chuỗi 1–100 ký tự, đã trim | `PROJECT_DISPLAY_NAME` (`backend/app/core/project.py`) | Có |
| `default_timezone` | Tên IANA hợp lệ | `Asia/Ho_Chi_Minh` | Có |
| `default_locale` | `vi` hoặc `en` | `vi` | Có |

`GET /api/v1/settings/public` trả về cả ba key này và không cần đăng nhập, phục vụ branding và timezone ở trang login. Thêm key mới vào registry là thay đổi API. Không thêm secret vào đây (ghi chú trong file registry).

Giá trị mặc định mang tên dự án nằm ở `backend/app/core/project.py` và `frontend/src/config/project.ts`. Copier ghi đè khi tạo project mới (xem [template-management](template-management.md)).

## Ngoại lệ đã biết

- `BOOTSTRAP_ADMIN_PASSWORD` được đọc qua `Settings.bootstrap_admin_password` (SecretStr) như mọi biến khác; nếu không đặt, `app.cli bootstrap-admin` hỏi mật khẩu tương tác.
- `backend/tests/conftest.py` đọc `TEST_DATABASE_URL` và `USER` từ env. Đây là code test, nằm ngoài runtime, nên được chấp nhận; ghi nhận để không nhầm là vi phạm runtime.

## Mẫu `.env` tối thiểu

Lấy từ `.env.example`. Giá trị `CHANGE_ME` phải được thay (`make setup` làm việc này tự động). File này **không** commit.

```dotenv
APP_NAME=liftsoft-project
APP_ENV=local
APP_BASE_URL=http://localhost:8080
COMPOSE_PROJECT_NAME=liftsoft-project

POSTGRES_USER=app
POSTGRES_PASSWORD=CHANGE_ME
POSTGRES_DB=app
DATABASE_URL=postgresql+asyncpg://app:CHANGE_ME@db:5432/app

SESSION_SECRET=CHANGE_ME
SESSION_IDLE_MINUTES=30
SESSION_MAX_HOURS=12
COOKIE_SECURE=false
CORS_ORIGINS=[]

LOG_LEVEL=INFO

MAIL_PROVIDER=smtp
MAIL_FROM=no-reply@example.com
SMTP_HOST=mailpit
SMTP_PORT=1025

VITE_API_BASE_PATH=/api/v1
```

Khi chạy backend **ngoài Docker**, `DATABASE_URL` trỏ tới `localhost` và `APP_BASE_URL=http://localhost:5173` (origin của Vite, cho kiểm tra Origin). Chi tiết: [getting-started](getting-started.md).

## Liên quan

- [Security](security.md) — session, CSRF, rate limit, secret
- [Deployment](deployment.md) — Secret Manager, biến theo môi trường cloud
- [Getting started](getting-started.md) — `make setup`, chạy ngoài Docker
- [Troubleshooting](troubleshooting.md) — lỗi cấu hình thường gặp
