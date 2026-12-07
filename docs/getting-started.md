# Getting started

> Cập nhật: 2026-11-16. Hướng dẫn chạy local và tạo module đầu tiên. Lệnh đã đối chiếu với `Makefile`,
> `compose.yml`, `scripts/setup-local.sh`.

## 1. Yêu cầu

| Công cụ | Bắt buộc | Ghi chú |
|---|---|---|
| Git | Có | |
| Docker + Docker Compose v2 | Có (cho `make setup`, `make dev`) | Daemon phải đang chạy |
| GNU Make hoặc tương đương | Có | `make` trên macOS đã có sẵn qua Xcode CLT |
| OpenSSL | Có | `setup-local.sh` dùng để sinh secret |
| uv 0.11.19 | Chỉ khi chạy ngoài Docker hoặc `make generate-client` | `backend/uv.lock` |
| Python 3.12 | Chỉ khi chạy ngoài Docker | |
| Node.js 22 và pnpm 11 | Chỉ khi chạy frontend ngoài Docker hoặc `make generate-client` | `packageManager` = pnpm@11.22.0 |

Nền tảng: macOS (ARM64/Intel) và Linux. Chưa có xác nhận Windows.

## 2. Chạy lần đầu với Docker

### 2.1 `make setup`

```bash
make setup
```

`scripts/setup-local.sh` làm lần lượt:

1. Kiểm tra `docker`, `docker compose` v2, daemon, `openssl`.
2. Nếu chưa có `.env`: tạo từ `.env.example` với `POSTGRES_PASSWORD` và `SESSION_SECRET` sinh ngẫu nhiên, `DATABASE_URL`
   trỏ `localhost:5432`, `chmod 600`. Nếu `.env` đã có: **giữ nguyên, không ghi đè**.
3. Từ chối tiếp tục nếu `.env` còn `POSTGRES_PASSWORD=CHANGE_ME`.
4. `docker compose build`.
5. `docker compose run --rm migrate`: `alembic upgrade head` rồi `seed-system` (permissions + role `admin`).
6. `seed-demo` (chỉ local/test): role `editor`, `auditor`, `viewer` và sản phẩm mẫu.
7. Bootstrap admin `admin@example.com` (đổi bằng `ADMIN_EMAIL`). Mật khẩu lấy từ `BOOTSTRAP_ADMIN_PASSWORD`; nếu không có,
   script sinh ngẫu nhiên và **in một lần** trên màn hình. Lưu vào password manager.

`make setup` chạy lại an toàn: `.env` không bị ghi đè, seed idempotent; khi đã có administrator, `bootstrap-admin` in
`an administrator already exists, nothing to do` và thoát bình thường, không tạo bản sao. Lệnh này **không xóa volume**.

Nếu muốn đặt email admin hoặc mật khẩu tự chọn:

```bash
ADMIN_EMAIL=ban@cong-ty.vn BOOTSTRAP_ADMIN_PASSWORD='<mật-khẩu-mạnh>' make setup
```

### 2.2 `make dev`

```bash
make dev
```

Lệnh chạy `docker compose up -d --build --wait gateway` và in các URL:

| Dịch vụ | URL | Ghi chú |
|---|---|---|
| Ứng dụng | http://localhost:8080 | Gateway: UI và `/api` cùng origin |
| API docs | http://localhost:8080/api/v1/docs | Chỉ khi `APP_ENV` là local/test/development |
| Mailpit | http://localhost:8025 | Xem email reset password (không gửi ra ngoài) |
| API trực tiếp | http://127.0.0.1:8000 | Chỉ bind localhost |
| Vite dev server | http://127.0.0.1:5173 | Chỉ bind localhost |

Các service: `db` (PostgreSQL 17, **không publish cổng**), `mailpit`, `migrate` (một lần), `api` (uvicorn `--reload`),
`web` (Vite), `gateway` (Nginx: `/api/*` và `/health/*` → API; còn lại → web).

### 2.3 Đăng nhập lần đầu

1. Mở http://localhost:8080. Chưa đăng nhập sẽ chuyển tới `/login?redirect=…`.
2. Đăng nhập bằng `admin@example.com` và mật khẩu từ `make setup`.
3. Vào **Người dùng** để tạo tài khoản thử nghiệm, hoặc **Vai trò & quyền** để xem catalogue.
4. Thử quên mật khẩu: vào `/forgot-password`, sau đó mở Mailpit (http://localhost:8025) để lấy link.

Đăng nhập thử không nên dùng mật khẩu này ngoài local.

### 2.4 Các lệnh hay dùng

| Lệnh | Tác dụng | Lưu ý |
|---|---|---|
| `make logs` | Theo dõi log tất cả service | |
| `make migrate` | Chạy `alembic upgrade head` + `seed-system` | |
| `make seed` / `make seed-demo` | Seed hệ thống / demo | `seed-demo` từ chối ngoài local/test |
| `make down` | Dừng service, **giữ volume DB** | |
| `make reset-local` | **XÓA volume DB local** | Yêu cầu gõ `reset`; chỉ dùng khi chấp nhận mất dữ liệu local |
| `make test` | Backend + frontend test trên DB cô lập | Dùng compose test |
| `make e2e` | Test stack + Playwright | Xem [testing standard](./testing-standard.md) |
| `make check` | Format, lint, type, architecture, structure, SDK drift | |
| `make generate-client` | Export OpenAPI, regenerate SDK | Cần uv và pnpm cục bộ |

Xem đầy đủ: `make help`.

## 3. Chạy không dùng Docker (tùy chọn)

Phù hợp khi debug nhanh. Cần PostgreSQL chạy sẵn và cổng được publish (compose không publish DB mặc định).

### 3.1 Backend

1. Bật cổng DB: bỏ comment dòng `ports` của service `db` trong `compose.yml` (hoặc chạy PostgreSQL 17 riêng).
   Đây là thay đổi cục bộ; không commit.
2. Chạy compose cho DB: `docker compose up -d db`.
3. Trong `.env`, đặt `APP_BASE_URL=http://localhost:5173` để khớp Origin của Vite (xem [troubleshooting](./troubleshooting.md#403-csrf_origin_mismatch)).
4. Chạy:

```bash
cd backend
uv sync --frozen
set -a; source ../.env; set +a
uv run alembic upgrade head
uv run python -m app.cli seed-system
uv run uvicorn app.main:create_app --factory --reload --port 8000
```

`DATABASE_URL` trong `.env` dùng `localhost:5432`. Nếu `.env` chưa có `DATABASE_URL` phù hợp, sửa tay.

Không nên `source` `.env` trong shell dùng chung; dùng shell riêng cho phiên làm việc.

### 3.2 Frontend

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev            # Vite trên :5173, proxy /api tới :8000
```

Mở http://localhost:5173. `VITE_API_BASE_PATH` mặc định `/api/v1`.

Kiểm tra cấu hình proxy trong `frontend/vite.config.ts` trước khi kết luận lỗi kết nối.

## 4. Kiểm tra nhanh sau khi chạy

| Kiểm tra | Lệnh | Kết quả mong đợi |
|---|---|---|
| Readiness | `curl -fsS http://localhost:8080/health/ready` | `{"status":"ok"}` |
| Public settings | `curl -fsS http://localhost:8080/api/v1/settings/public` | JSON branding |
| Test backend | `make test-backend` | pytest xanh |
| Static gates | `make check` | Xanh (nếu thiếu file README/CHANGELOG, `check-structure` báo lỗi — xem [template management](./template-management.md#5-release-tag-semver-changelog)) |

## 5. Tutorial: tạo module đầu tiên

Mục tiêu: thêm một module `inventory-item` (tên minh họa) theo đúng mẫu `sample`. Mọi đường dẫn dưới đây có thật trong
repo. Sao chép cấu trúc, đổi tên, đừng sao chép logic nghiệp vụ không cần.

Đọc trước: [module sample](./modules/sample/README.md) (tham chiếu đầy đủ), [backend standard](./backend-standard.md),
[frontend standard](./frontend-standard.md), [ADR-0001](./adr/0001-modular-monolith.md).

Quy ước đặt tên: domain `inventory` (số ít/nhiều tùy quyết định, giữ nhất quán với `sample`); permission `inventory:read`…

### Bước 1: Tạo ADR nếu có quyết định mới

Nếu module đưa vào pattern mới (bảng mới với quan hệ phức tạp, dependency mới, quyền mới ngoài catalogue), tạo ADR
từ `docs/adr/0000-template.md` trước khi code. Module đơn giản theo mẫu `sample` không cần ADR.

### Bước 2: Backend domain

Tạo `backend/app/domains/inventory/` với các file giống `sample`:

| File | Vai trò | Tham chiếu |
|---|---|---|
| `__init__.py` | Public interface: chỉ export những gì domain khác được phép dùng | `backend/app/domains/sample/__init__.py` |
| `models.py` | SQLAlchemy model, constraint | `backend/app/domains/sample/models.py` |
| `schemas.py` | Pydantic: `…Create`, `…Update`, `…Read` (`ORMReadModel`) | `backend/app/domains/sample/schemas.py` |
| `repository.py` | Chỉ query và flush, không commit | `backend/app/domains/sample/repository.py` |
| `service.py` | Rule nghiệp vụ, `transactional()`, audit trong cùng transaction | `backend/app/domains/sample/service.py` |
| `dependencies.py` | Provider service cho FastAPI | `backend/app/domains/sample/dependencies.py` |
| `router.py` | Endpoint, `require_permission(...)`, không có ORM/repository | `backend/app/domains/sample/router.py` |

Quy tắc phải nhớ (checker sẽ fail nếu vi phạm):

- Router không import ORM hoặc repository (BE1). Service không import FastAPI (BE2). Repository không gọi service/router (BE3).
- Import domain khác chỉ qua package root, ví dụ `from app.domains.auth import Principal, require_permission` (BE5).
- Service dùng `async with transactional(self.session):` và ghi audit trong khối đó.

### Bước 3: Migration

Sinh migration từ model đã khai báo trong `models_registry`:

```bash
cd backend
uv run alembic revision --autogenerate -m "add inventory items"
```

Review file sinh ra (tên bảng, constraint, index, `downgrade`). Đặt tên constraint theo `NAMING_CONVENTION` trong `app/db/base.py`.

Kiểm tra:

```bash
uv run alembic upgrade head && uv run alembic check
```

Quy tắc: không sửa migration đã release; tạo migration mới. Migration của dự án này chỉ có một file khởi tạo
(`20261116_0001_initial_schema.py`) vì đây là bản v0.1 chưa release.

### Bước 4: Đăng ký model

Thêm import model vào `backend/app/db/models_registry.py` để Alembic thấy bảng mới. Nếu không, autogenerate không sinh migration.

### Bước 5: Catalogue permission

Thêm code vào `PERMISSIONS` trong `backend/app/domains/roles/catalogue.py`, ví dụ:

```python
"inventory:read": "Xem tồn kho",
"inventory:update": "Cập nhật tồn kho",
```

Quyền mới chỉ có hiệu lực cho role khi đã được seed. `admin` được đồng bộ tự động vì nó nhận toàn bộ `sorted(PERMISSIONS)`.
Chạy `make seed` (hoặc `make migrate`) để đồng bộ catalogue.

Không tạo permission ngoài catalogue; API guard phải dùng đúng code.

### Bước 6: Mount router

Mở `backend/app/api/v1.py`, import router mới và thêm vào tuple `for router in (...)`:

```python
from app.domains.inventory.router import router as inventory_router
# ...
for router in (auth_router, users_router, roles_router, audit_router, settings_router, sample_router, inventory_router):
```

Path của router đặt trong `APIRouter(prefix="/inventory/items", tags=["inventory"])`. Mount tại `/api/v1` là tự động.

### Bước 7: Test backend

Thêm `backend/tests/api/test_inventory_api.py` theo mẫu `test_sample_products_api.py`. Tối thiểu:

- CRUD đi qua và có audit đúng action.
- Thiếu permission → 403; chưa đăng nhập → 401.
- Mutation không có `X-CSRF-Token` → 403.
- Validation sai → 422 với field.

Thêm unit test cho service nếu có rule (mẫu `test_sample_service_unit.py`).

Chạy:

```bash
cd backend
uv run ruff format --check . && uv run ruff check . && uv run mypy app
uv run pytest -q tests/api/test_inventory_api.py
```

Dùng `TEST_DATABASE_URL` trỏ PostgreSQL cô lập, hoặc `make test-backend`.

### Bước 8: Regenerate SDK

Sau khi đổi endpoint hoặc schema:

```bash
make generate-client
git status   # backend/openapi.json và frontend/src/api/generated/ phải thay đổi
```

Commit cả ba: source, `backend/openapi.json`, `frontend/src/api/generated/`. CI job `contract-drift` sẽ fail nếu thiếu.

### Bước 9: Frontend feature

Tạo `frontend/src/features/inventory/`:

| Thư mục/file | Vai trò | Tham chiếu |
|---|---|---|
| `index.ts` | Public interface cho route | `frontend/src/features/sample/index.ts` |
| `api/inventory-api.ts` | Hook TanStack Query, `api` client, `Schema<"…">` | `frontend/src/features/sample/api/products-api.ts` |
| `components/` | Form, badge | `frontend/src/features/sample/components/product-form.tsx` |
| `pages/` | Trang list/detail/form, nhận props | `frontend/src/features/sample/pages/` |

Quy tắc:

- Không import feature khác ngoài `index.ts` của feature đó (FE2).
- Không import `app/` từ feature (FE3). Feature không đăng ký route.
- Dùng `Schema<"InventoryItemRead">` từ `@/api`, không viết tay type endpoint.
- Form: RHF + Zod; lỗi server qua `applyServerErrors`.
- Chuỗi mới: đặt trong `lib/i18n.ts` nếu dùng chung; nếu chỉ dùng trong feature, ghi nhận là chuỗi inline (giới hạn đã biết).

### Bước 10: Route

Thêm route trong `frontend/src/app/router.tsx`, theo mẫu route sample:

- Khai báo `createRoute` với `getParentRoute: () => appLayoutRoute`, `path`.
- `validateSearch` bằng Zod nếu có filter/sort trên URL.
- Trang yêu cầu quyền: dùng guard `RequirePermission` (cùng cách route sample làm) để trả `ForbiddenState`.
- Thêm route vào `routeTree` theo đúng cách file hiện có làm.

Đọc `router.tsx` từ dòng 188 (`/sample/products`) để lấy mẫu chính xác.

### Bước 11: Mục nav

Thêm entry vào `NAVIGATION` trong `frontend/src/app/navigation.ts`:

```ts
{
  to: "/inventory/items",
  labelKey: "nav.inventory",   // thêm key này vào lib/i18n.ts (vi và en)
  description: "Quản lý tồn kho",
  icon: Boxes,                 // import từ lucide-react
  permission: "inventory:read",
},
```

Menu chỉ hiện khi `visibleNavigation` thấy quyền. Đây là UX; backend đã chặn.

### Bước 12: Frontend test

- Component test cho form (mẫu `product-form.test.tsx`): validate, submit, lỗi server.
- Chạy `cd frontend && pnpm test && pnpm lint && pnpm typecheck`.
- E2E (tùy chọn nhưng khuyến nghị): thêm vào `frontend/e2e/` theo mẫu `sample-products.spec.ts`, dùng helper `support.ts`.

### Bước 13: Tài liệu module

1. Copy `docs/modules/_template/README.md` thành `docs/modules/inventory/README.md`.
2. Điền đủ 14 mục. Mỗi acceptance criterion phải ánh xạ tới tên test có thật.
3. Thêm link module vào danh sách module trong `docs/architecture.md` nếu có.
4. Nếu module có quyết định kiến trúc, thêm ADR và link trong mục "ADR liên quan".

### Bước 14: Kiểm tra cuối

```bash
make check
make test
make e2e        # khi thay đổi UI hoặc luồng chính
```

Trước khi mở PR: đính kèm evidence (output test, ảnh UI desktop và 375 px), link RiseHub và estimate/actual theo
[PR template](../.github/pull_request_template.md).

## 6. Gỡ lỗi nhanh

Xem [troubleshooting](./troubleshooting.md). Các lỗi thường gặp khi làm theo tutorial:

- Migration không sinh bảng → model chưa import trong `models_registry`.
- Router mới trả 404 → chưa thêm vào tuple trong `api/v1.py`.
- Permission mới không có trong menu của admin → chưa chạy seed sau khi đổi catalogue.
- SDK drift fail trong CI → chưa chạy `make generate-client` và commit artifact.

## Liên quan

- [Troubleshooting](./troubleshooting.md)
- [Testing standard](./testing-standard.md)
- [Code standards](./code-standards.md)
- [Configuration](./configuration.md)
- [Template management](./template-management.md)
