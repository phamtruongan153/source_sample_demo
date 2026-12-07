# Troubleshooting

> Cập nhật: 2026-11-16. Mỗi mục gồm: triệu chứng, nguyên nhân đã xác minh, chẩn đoán an toàn, cách xử lý.
>
> **Nguyên tắc:** chẩn đoán trước khi xóa. Các lệnh phá hủy (`make reset-local`, `docker compose down -v`, xóa volume)
> được đánh dấu **CẢNH BÁO** và chỉ dùng khi chấp nhận mất dữ liệu local.

## Mục lục

- [Kiểm tra cơ bản](#kiểm-tra-cơ-bản)
- [Đăng nhập và phiên](#đăng-nhập-và-phiên)
- [403 CSRF_ORIGIN_MISMATCH](#403-csrf_origin_mismatch)
- [403 CSRF_INVALID](#403-csrf_invalid)
- [429 RATE_LIMITED, đặc biệt trong E2E](#429-rate_limited-đặc-biệt-trong-e2e)
- [Migration và alembic drift](#migration-và-alembic-drift)
- [Port đã bị chiếm](#port-đã-bị-chiếm)
- [.env có placeholder hoặc thiếu biến](#env-có-placeholder-hoặc-thiếu-biến)
- [SDK drift](#sdk-drift)
- [Playwright: lệch phiên bản trình duyệt](#playwright-lệch-phiên-bản-trình-duyệt)
- [Chromium và timezone alias](#chromium-và-timezone-alias)
- [Email reset không thấy](#email-reset-không-thấy)
- [Lỗi kết nối DB khi chạy ngoài Docker](#lỗi-kết-nối-db-khi-chạy-ngoài-docker)
- [Vite chạy nhưng API lỗi](#vite-chạy-nhưng-api-lỗi)
- [Bundle quá lớn cảnh báo khi build](#bundle-quá-lớn-cảnh-báo-khi-build)
- [Reset local (destructive)](#reset-local-destructive)

## Kiểm tra cơ bản

Chạy các lệnh này trước khi đoán nguyên nhân:

```bash
docker compose ps                                 # trạng thái service
docker compose logs --tail=100 api                # log API (JSON)
curl -i http://localhost:8080/health/ready        # 200 = DB sẵn sàng; 503 = DB không phản hồi
curl -i http://localhost:8080/health/live         # 200 = process sống
```

Log API là JSON có `request_id`. Lấy `request_id` từ header `X-Request-ID` của response để tra log.

## Đăng nhập và phiên

| Triệu chứng | Nguyên nhân đã xác minh | Xử lý |
|---|---|---|
| "Email hoặc mật khẩu không đúng" với mật khẩu đúng | Sai email; tài khoản bị khóa (thông điệp chung có chủ ý) | Kiểm tra email; kiểm tra `status` của user trong Người dùng (qua admin khác). Kiểm tra log `auth.login` outcome `failure` trong audit |
| Liên tục bị đẩy về `/login` sau khi đăng nhập | Cookie không được gửi: domain/port khác origin, hoặc `COOKIE_SECURE=true` trên HTTP | Local dùng `http://localhost:8080` và `COOKIE_SECURE=false`. Đừng mở app qua `127.0.0.1` nếu đã đăng nhập qua `localhost` |
| Đăng nhập xong trang trắng hoặc lỗi 403 khi lưu | CSRF token không được nạp | Tải lại trang: `fetchSession` gọi `GET /auth/csrf` |
| Đổi `SESSION_SECRET` xong không đăng nhập được | Đúng hành vi: đổi secret hết hiệu lực mọi session và CSRF | Đăng nhập lại |

Kiểm tra cookie: DevTools → Application → Cookies → `lsft_session` phải có `HttpOnly`, `SameSite=Lax`.

## 403 CSRF_ORIGIN_MISMATCH

**Triệu chứng:** mutation hoặc đăng nhập trả `403` với `error.code = CSRF_ORIGIN_MISMATCH`.

**Nguyên nhân (đã xác minh trong `backend/app/domains/auth/dependencies.py`):** header `Origin` (hoặc `Referer` nếu thiếu
Origin) không thuộc `allowed_origins`. `allowed_origins` = origin của `APP_BASE_URL` + các giá trị trong `CORS_ORIGINS`.

Hay gặp nhất: chạy frontend bằng Vite (`http://localhost:5173`) nhưng `APP_BASE_URL` vẫn là `http://localhost:8080`.

**Chẩn đoán:**

```bash
grep -E '^(APP_BASE_URL|CORS_ORIGINS)=' .env
```

**Xử lý:**

- Chạy qua gateway: dùng `http://localhost:8080`, giữ `APP_BASE_URL=http://localhost:8080`.
- Chạy Vite ngoài Docker: đặt `APP_BASE_URL=http://localhost:5173` trong `.env` rồi khởi động lại API.
- Hoặc thêm origin vào `CORS_ORIGINS` (dạng JSON list hoặc chuỗi phân tách bằng dấu phẩy).
- Không đặt wildcard. Không tắt kiểm tra Origin.

## 403 CSRF_INVALID

**Triệu chứng:** `403` với `CSRF_INVALID`, thường sau khi tải lại trang hoặc sau khi đổi mật khẩu ở tab khác.

**Nguyên nhân:** request thay đổi trạng thái không có header `X-CSRF-Token`, hoặc token không khớp với session hiện tại.
Token được giữ trong bộ nhớ frontend và nạp lại khi `/auth/me` thành công.

**Xử lý:** tải lại trang (sẽ gọi `GET /auth/csrf`). Nếu vẫn lỗi: đăng nhập lại. Nếu đang dùng API client tự viết,
lấy token từ `POST /auth/login` hoặc `GET /auth/csrf` và gửi header này trên mọi `POST`, `PUT`, `PATCH`, `DELETE`.

## 429 RATE_LIMITED, đặc biệt trong E2E

**Triệu chứng:** `429` với `Retry-After`. E2E chạy nhiều lần đăng nhập từ cùng một IP thì bị chặn.

**Nguyên nhân đã xác minh (`backend/app/domains/auth/service.py`):**

| Giới hạn | Ngưỡng mặc định | Cấu hình |
|---|---|---|
| Login theo IP + email | 10 / 300 s | `LOGIN_RATE_LIMIT` (cửa sổ `LOGIN_RATE_WINDOW_SECONDS`) |
| Login theo IP | 50 / 300 s | = 5 × `LOGIN_RATE_LIMIT` |
| Reset theo IP + email | 5 / 900 s | `RESET_RATE_LIMIT` |
| Reset theo IP | 20 / 900 s | = 4 × `RESET_RATE_LIMIT` |

Bộ đếm lưu **trong bộ nhớ** của từng process; restart API sẽ xóa bộ đếm.

**Xử lý:**

- Test stack (`compose.test.yml`) đã đặt `LOGIN_RATE_LIMIT: "1000"` để E2E không bị chặn. Nếu vẫn 429, kiểm tra biến này đã
  đến container `api`: `docker compose -f compose.test.yml -p <project>-test exec api env | grep LOGIN_RATE`.
- Ở local: đợi hết cửa sổ (xem `Retry-After`) hoặc `docker compose restart api` (xóa bộ đếm trong bộ nhớ; không xóa dữ liệu).
- Không tăng ngưỡng ở production để "sửa" test. Production cần limiter ở gateway (xem [bảo mật](./security.md)).

## Migration và alembic drift

**Triệu chứng:** `alembic check` báo khác biệt; API lỗi `column does not exist`; `make check-backend` fail ở bước `alembic check`.

**Nguyên nhân thường gặp:**

1. Đổi model nhưng chưa tạo migration.
2. Migration đã sửa sau khi đã apply trên DB local.
3. Model chưa được import trong `backend/app/db/models_registry.py` nên autogenerate bỏ sót.

**Chẩn đoán (không phá hủy):**

```bash
docker compose run --rm migrate alembic current
docker compose run --rm migrate alembic check
docker compose run --rm migrate alembic heads
```

**Xử lý:**

- Thiếu migration: `alembic revision --autogenerate -m "<mô tả>"`, review file sinh ra, rồi `alembic upgrade head`.
- Đã sửa migration đã apply trên local: tạo migration mới. **Không** sửa migration đã release.
- Muốn làm lại DB local từ đầu: xem [Reset local](#reset-local-destructive) (**CẢNH BÁO**).

Dự án này hiện có một migration khởi tạo (`20261116_0001_initial_schema.py`). Kiểm tra `alembic heads` chỉ có một head.

## Port đã bị chiếm

**Triệu chứng:** `make dev` báo `port is already allocated` hoặc `address already in use`.

Các cổng dùng: **8080** (gateway), **8000** (API), **5173** (Vite), **8025** (Mailpit), **18080** (test stack).

**Chẩn đoán (macOS/Linux):**

```bash
lsof -nP -iTCP:8080 -sTCP:LISTEN
```

**Xử lý:** dừng tiến trình chiếm cổng, hoặc đổi cổng trong `compose.yml` (phần `ports`). `make e2e` đặt `E2E_BASE_URL=http://localhost:18080` trong `Makefile`; `playwright.config.ts` mặc định `8080` khi không có biến này. Đừng đổi cổng test stack nếu không cần.

## .env có placeholder hoặc thiếu biến

**Triệu chứng:**

- `make setup` báo `.env still contains placeholder secrets`.
- Compose báo `POSTGRES_PASSWORD … run make setup` hoặc `SESSION_SECRET … run make setup`.
- API ở `staging`/`production` không khởi động: `Insecure configuration: …`.

**Nguyên nhân:** `.env` được tạo từ `.env.example` nhưng chưa được setup; hoặc `.env` cũ còn `CHANGE_ME`.

**Chẩn đoán (không in secret ra màn hình):**

```bash
grep -cE '^(POSTGRES_PASSWORD|SESSION_SECRET)=CHANGE_ME' .env   # 0 là đúng
awk -F= '/^SESSION_SECRET=/{print length($2)}' .env           # >= 32 khi staging/production
```

**Xử lý:**

- Local: chạy `make setup`. Nếu `.env` đã hỏng, sửa tay hoặc đổi tên `.env` sang `.env.bak` rồi `make setup`
  (script sẽ tạo `.env` mới; mật khẩu DB cũ không còn dùng được nếu volume DB đã được tạo với mật khẩu cũ).
- Staging/production: secret lấy từ Secret Manager, **không** từ `.env`.
- Không commit `.env`, không dán secret vào issue, chat, hay log.

Lưu ý quan trọng: nếu `POSTGRES_PASSWORD` thay đổi nhưng volume `db-data` đã tồn tại, PostgreSQL vẫn giữ mật khẩu cũ.
Khi đó cần hoặc khôi phục mật khẩu cũ, hoặc reset volume local (**CẢNH BÁO**).

## SDK drift

**Triệu chứng:** CI job `contract-drift` fail; `make check-frontend` báo `OpenAPI/SDK drift: commit the regenerated files`.

**Nguyên nhân:** đổi endpoint hoặc schema nhưng chưa regenerate, hoặc regenerate ra khác với commit.

**Xử lý:**

```bash
make generate-client
git diff --stat -- backend/openapi.json frontend/src/api/generated
```

Nếu diff hợp lý (đúng thay đổi API): commit cả `backend/openapi.json` và `frontend/src/api/generated/`.
Nếu diff không liên quan đến thay đổi của bạn: kiểm tra phiên bản `uv`/`pnpm` cục bộ và `pnpm install --frozen-lockfile`.
Không sửa tay file generated.

`make generate-client` cần `uv` ở `backend/` và `pnpm` ở `frontend/` trên máy local (không chạy trong Docker).

## Playwright: lệch phiên bản trình duyệt

**Triệu chứng:** `pnpm exec playwright test` báo browser chưa cài, hoặc phiên bản Chromium không khớp với Playwright đã cài.

**Chẩn đoán:**

```bash
cd frontend && pnpm exec playwright --version && pnpm exec playwright install --dry-run chromium
```

**Xử lý:**

- Cài browser đúng phiên bản Playwright: `pnpm exec playwright install chromium` (CI dùng `--with-deps chromium`).
- Hoặc dùng Chrome đã cài trên máy: `PW_CHANNEL=chrome pnpm exec playwright test`. Biến này đọc trong `playwright.config.ts`.

## Chromium và timezone alias

**Triệu chứng:** Select múi giờ không hiển thị giá trị đang lưu (ví dụ `Asia/Ho_Chi_Minh` hiển thị khác), hoặc dữ liệu
test kỳ vọng `Asia/Ho_Chi_Minh` nhưng trình duyệt báo `Asia/Saigon`.

**Nguyên nhân:** Chromium liệt kê alias IANA (`Asia/Saigon`) trong `Intl`. Đã sửa ở UI: select luôn chứa giá trị đã lưu.

**Xử lý:** kiểm tra `frontend/e2e` và `playwright.config.ts` dùng `timezoneId: "Asia/Ho_Chi_Minh"`. So sánh bằng ID chuẩn,
không so bằng tên hiển thị. Xem [UI quality, mục Z](./ui-quality.md#9-múi-giờ-timezone-labels).

## Email reset không thấy

**Triệu chứng:** nhấn "Quên mật khẩu" nhưng không có email.

**Nguyên nhân và cách kiểm tra:**

- Quên mật khẩu luôn trả 204 dù email có tồn tại hay không (có chủ ý). Đừng suy ra từ giao diện.
- Local: email nằm trong Mailpit: http://localhost:8025.
- Kiểm tra `MAIL_PROVIDER` và `SMTP_HOST`: local là `smtp` trỏ `mailpit:1025`. Với `console`, email in ra log API.
- Token hết hạn sau `PASSWORD_RESET_MINUTES` (mặc định 15); yêu cầu mới vô hiệu hóa token cũ.
- Link đúng dạng `APP_BASE_URL/reset-password?token=…`. Nếu `APP_BASE_URL` sai, link sai.

## Lỗi kết nối DB khi chạy ngoài Docker

**Triệu chứng:** `connection refused` tới `localhost:5432`.

**Nguyên nhân:** compose không publish cổng DB mặc định (dòng `ports` bị comment).

**Xử lý:** xem [Chạy không dùng Docker](./getting-started.md#3-chạy-không-dùng-docker-tùy-chọn). Bật publish cục bộ, đảm bảo
không commit thay đổi đó. Kiểm tra `DATABASE_URL` trong `.env` dùng `localhost` (không phải `db`).

## Vite chạy nhưng API lỗi

**Triệu chứng:** trang tải nhưng mọi request `/api/v1/...` lỗi 502/404 hoặc network error.

**Chẩn đoán:**

- Vite proxy `/api` tới `:8000` (xem `frontend/vite.config.ts`). API có đang chạy?
  `curl -i http://127.0.0.1:8000/health/live`.
- `VITE_API_BASE_PATH` có khớp `/api/v1` không.
- Nếu dùng gateway (`:8080`), đừng truy cập API qua `:5173` mà không có proxy.

## Bundle quá lớn cảnh báo khi build

**Triệu chứng:** `pnpm build` hoặc `vite build` cảnh báo chunk chính > 500 kB.

**Trạng thái:** đã biết và được ghi nhận. Chưa có route-level code splitting. Đây là cảnh báo, không phải lỗi build.
Xem [ADR-0004](./adr/0004-frontend-router-state-ui.md).

## Reset local (destructive)

> **CẢNH BÁO — XÓA DỮ LIỆU LOCAL.** Các lệnh dưới đây xóa volume PostgreSQL local. Mất toàn bộ user, sản phẩm,
> audit, session. Chỉ dùng trên máy phát triển khi đã xác nhận không có dữ liệu cần giữ.

Cách an toàn nhất, có xác nhận:

```bash
make reset-local     # yêu cầu gõ đúng chữ: reset
make setup           # tạo lại DB, migrate, seed, bootstrap admin mới
```

Không chạy `docker compose down -v` trong script hay CI. `make down` không xóa volume (đúng thiết kế).

Không bao giờ chạy các lệnh trên với `APP_ENV=staging` hoặc `production`; chúng không tồn tại trong quy trình deploy và
không được phép trên hạ tầng thật.

## Khi vẫn chưa giải quyết được

1. Thu thập: output `docker compose ps`, log API quanh thời điểm lỗi (có `request_id`), phiên bản: `make --version`,
   `docker compose version`, `uv --version`, `pnpm --version`.
2. Không đính kèm `.env`, cookie, token, mật khẩu, hay dữ liệu thật vào issue.
3. Ghi bước tái hiện và kết quả mong đợi so với thực tế.

## Liên quan

- [Getting started](./getting-started.md)
- [Configuration](./configuration.md)
- [Testing standard](./testing-standard.md)
- [Deployment](./deployment.md)
