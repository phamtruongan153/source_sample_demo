# Kiến trúc hệ thống

> Trạng thái: đã đối chiếu với code ngày 2026-11-16. Nguồn chuẩn: `LiftSoft_Fullstack_Master_Technical_Specification_v1.0.md` (ARCH-01..ARCH-05).

Tài liệu này mô tả ranh giới module, luồng xử lý và các luật phụ thuộc mà CI kiểm tra tự động. Mục tiêu: người mới đọc xong biết code mới phải đặt ở đâu và được phép import gì.

## Contents

- [Tổng quan](#tổng-quan)
- [Sơ đồ triển khai và layer](#sơ-đồ-triển-khai-và-layer)
- [Phụ thuộc giữa các domain](#phụ-thuộc-giữa-các-domain)
- [Vòng đời một request](#vòng-đời-một-request)
- [Transaction và audit](#transaction-và-audit)
- [Quy tắc cross-domain](#quy-tắc-cross-domain)
- [Kiến trúc frontend](#kiến-trúc-frontend)
- [Architecture checker](#architecture-checker)
- [Quy trình ngoại lệ và ADR](#quy-trình-ngoại-lệ-và-adr)
- [Liên quan](#liên-quan)

## Tổng quan

- **Modular monolith**: một backend FastAPI, một frontend React SPA, một PostgreSQL. Không microservice. Lý do và đánh giá thay thế: [ADR 0001](adr/0001-modular-monolith.md).
- Backend là một FastAPI app chính (`backend/app/main.py::create_app`) mount một sub-application API tại `/api/v1` (`create_api_app`). Chi tiết contract xem [api-standard](api-standard.md).
- Frontend gọi API **same-origin** qua gateway Nginx (`/api`), nên không cần CORS cho luồng thông thường. Cookie session `lsft_session` là cơ chế xác thực duy nhất của browser ([security](security.md)).
- Schema PostgreSQL do Alembic quản lý; xem [database-standard](database-standard.md).

## Sơ đồ triển khai và layer

Sơ đồ chạy local (`compose.yml`):

```mermaid
flowchart LR
    B[Browser] -->|:8080| G[gateway - nginx]
    G -->|/api/, /health/| A[api - FastAPI :8000]
    G -->|/| W[web - Vite :5173]
    A --> D[(db - PostgreSQL 17)]
    A -->|SMTP| M[mailpit - local only]
    MG[migrate - one-shot] --> D
```

Layer backend (ARCH-02). Mũi tên là chiều được phép gọi:

```mermaid
flowchart TD
    A[main.py / api/v1.py] --> B[Domain router]
    B --> C[Domain service]
    C --> D[Repository]
    D --> E[(PostgreSQL)]
    C --> F[integrations/ adapter]
    B -. guard .-> AUTH[domains/auth guards]
```

| Thành phần | Trách nhiệm | Không được |
|---|---|---|
| `main.py` | App factory, lifespan, middleware, mount router | Nghiệp vụ, query DB |
| `api/v1.py` | Ghép router các domain theo prefix | Nghiệp vụ |
| `core/` | `config.py` (Settings), `security.py`, `exceptions.py`, `middleware.py`, `logging.py`, `rate_limit.py` | Import domain hoặc model nghiệp vụ |
| `db/` | Engine, `transactional()`, `Base`, mixins, `models_registry.py` | Nghiệp vụ |
| `shared/` | Pagination, sort whitelist, schema dùng chung | Quy tắc của một domain |
| `integrations/<provider>/` | Adapter HTTP/SMTP: timeout, mapping lỗi | Quyết định nghiệp vụ |
| `domains/<name>/router.py` | Parse HTTP, khai báo guard, gọi service, chọn status | Import ORM model, query, commit |
| `domains/<name>/service.py` | Nghiệp vụ, transaction boundary, audit | Import FastAPI / HTTPException |
| `domains/<name>/repository.py` | SQLAlchemy query, `flush()` | Gọi service, tự `commit()` |
| `domains/<name>/models.py` | Mapping entity, constraint | Logic HTTP |
| `domains/<name>/schemas.py` | DTO Pydantic vào/ra | Trả `password_hash`, token, ORM object |
| `domains/<name>/dependencies.py` | Wiring `Depends`, dựng service | Nghiệp vụ |
| `domains/<name>/__init__.py` | **Public interface** của domain | Export model/repository nội bộ |

Nguồn kiểm chứng: `backend/app/main.py`, `backend/app/api/v1.py`, các file `router.py`/`service.py` trong `backend/app/domains/sample/`.

## Phụ thuộc giữa các domain

Có hai đồ thị, và cần phân biệt rõ:

**1. Đồ thị service (quan trọng nhất)** — import thực tế trong `service.py`:

```mermaid
flowchart LR
    AUTH[auth] --> USERS[users]
    AUTH --> ROLES[roles]
    AUTH --> AUDIT[audit]
    USERS --> ROLES
    USERS --> AUDIT
    ROLES --> AUDIT
    SETTINGS[settings] --> AUDIT
    SAMPLE[sample] --> AUDIT
```

**2. Đồ thị router/wiring** — mọi router đều import **guard** (`require_permission`, `Principal`) từ `app.domains.auth`, và `users/dependencies.py` lấy `get_session_revoker` từ auth:

```mermaid
flowchart LR
    ROUTERS[router của users, roles, audit, settings, sample] -->|guard| AUTH[auth]
    USERS[users/dependencies.py] -->|"get_session_revoker (port)"| AUTH
```

Hệ quả:

- Ở **tầng service** đồ thị là DAG: `audit` không phụ thuộc domain nào; `auth` ở trên cùng.
- Ở **tầng router/wiring** có chu trình cấp package (`auth` → `users`/`roles`/`audit` ở service, còn router của các domain đó → `auth` để lấy guard). Chu trình này không gây lỗi import vì `__init__.py` của các domain không import router. Đây là điểm cần ghi nhận, xem [Concerns trong báo cáo](#ghi-chú-về-chu-trình-wiring).

| Domain | Phụ thuộc service | Public interface (`__init__.py`) |
|---|---|---|
| `audit` | không | `AuditService`, `AuditActor`, `AuditOutcome`, `redact_metadata` |
| `roles` | `audit` | `RoleService`, `RoleActor`, `RoleGrant`, `RoleSummary`, `ADMIN_ROLE_CODE`, `PERMISSIONS` |
| `users` | `roles`, `audit` | `UserService`, `SessionRevoker` (port), `UserAccount`, `UserStatus`, `ensure_password_policy` |
| `auth` | `users`, `roles`, `audit` | `AuthService`, guards (`get_principal`, `require_permission`, `require_trusted_origin`...), `Principal` |
| `settings` | `audit` | `SettingsService`, `PublicSettings` |
| `sample` | `audit` | `ProductService` |

### Ghi chú về chu trình wiring

`users` cần revoke toàn bộ session của user khi khóa tài khoản hoặc đổi mật khẩu. Thay vì import `auth`, `users/service.py` khai báo Protocol `SessionRevoker` (port). `AuthService` implement port này. Việc **gắn** implementation vào users nằm ở `users/dependencies.py::get_session_revoker`, nơi import `app.domains.auth` (package root). Đây là điểm wiring, không phải điểm nghiệp vụ, nhưng về mặt phụ thuộc thì `users` vẫn biết đến `auth` ở tầng dependencies. Nếu số lượng port tăng, nên chuyển wiring lên composition root (`app/api/` hoặc `main.py`) theo đúng ARCH-03.

## Vòng đời một request

```mermaid
sequenceDiagram
    participant C as Browser
    participant G as gateway (nginx)
    participant M as Middleware stack
    participant R as Router (/api/v1)
    participant AG as Guard (get_principal)
    participant S as Service
    participant DB as PostgreSQL
    C->>G: HTTPS /api/v1/sample/products (cookie lsft_session)
    G->>M: proxy_pass api:8000
    M->>M: RequestContext (X-Request-ID, log JSON)
    M->>M: SecurityHeaders, BodySizeLimit (1 MiB)
    M->>R: route match
    R->>AG: require_permission("sample:create")
    AG->>AG: đọc cookie, authenticate session, kiểm tra CSRF (unsafe method)
    AG->>R: Principal (permissions từ DB)
    R->>S: create_product(actor, data)
    S->>DB: transactional(): insert + audit.record (cùng transaction)
    S->>DB: commit một lần
    S-->>R: ProductRead (DTO)
    R-->>C: 201 JSON
```

Thứ tự middleware (`main.py`, comment "last added = outermost"): `RequestContextMiddleware` ngoài cùng, sau đó `SecurityHeadersMiddleware`, `BodySizeLimitMiddleware`, rồi `CORSMiddleware` (chỉ khi có `CORS_ORIGINS`) sát app.

Lưu ý: `get_principal` xác thực session **trước** khi kiểm tra CSRF, nên request không có cookie nhận 401 chứ không nhận 403. Chi tiết: [security](security.md).

## Transaction và audit

Quy tắc ARCH-04 được hiện thực bằng hai thành phần:

- `backend/app/db/session.py::transactional(session)`: `commit()` một lần khi block thành công, `rollback()` và re-raise khi có lỗi bất kỳ (kể cả lỗi ghi audit).
- Repository chỉ `flush()`; service sở hữu transaction.

Mẫu chuẩn (rút gọn từ `backend/app/domains/sample/service.py`):

```python
async def create_product(self, actor: AuditActor, data: ProductCreate) -> ProductRead:
    async with transactional(self.session):
        if await self.repository.get_by_sku(data.sku):
            raise SkuTakenError
        product = Product(**data.model_dump())
        await self.repository.add(product)  # chỉ flush
        await self.audit.record(
            action="sample.product_created",
            resource_type="product",
            resource_id=product.id,
            actor=actor,
            metadata={"after": _snapshot(product)},
        )
    return ProductRead.model_validate(product)
```

Hệ quả đã được kiểm chứng bằng test: nếu ghi audit lỗi thì mutation bị rollback (integration test). Đăng nhập sai vẫn ghi audit `auth.login` failure **trước** khi raise, vì đó là bản ghi bảo mật cần tồn tại.

Không giữ transaction mở khi chờ network dài. Gửi e-mail reset mật khẩu được thực hiện **sau** commit; xem [backend-standard](backend-standard.md#integrations-adapter-pattern).

## Quy tắc cross-domain

1. Domain khác chỉ import qua **package root** `app.domains.<domain>`:
   ```python
   from app.domains.roles import RoleService          # đúng
   from app.domains.roles.repository import RoleRepository  # sai (BE5)
   ```
2. Không đọc repository hoặc model của domain khác để bypass quy tắc nghiệp vụ.
3. Khi hai domain cần phối hợp theo chiều ngược lại, dùng **port** (Protocol) được định nghĩa ở domain dùng, và inject implementation tại wiring. Ví dụ: `SessionRevoker`.
4. Foreign key DB có thể trỏ sang bảng domain khác (ví dụ `audit_logs.actor_id` → `users.id`). Đây không phải quyền import model.
5. `shared/` không được chứa nghiệp vụ "chưa biết đặt ở đâu".

## Kiến trúc frontend

```mermaid
flowchart TD
    A[src/app: router, providers, composition] --> B[features/&lt;name&gt;/index.ts]
    B --> C[features/&lt;name&gt;/pages, components]
    C --> D[features/&lt;name&gt;/api, hooks]
    D --> E[src/api: transport + generated SDK]
    C --> F[src/components, layouts, lib, hooks]
```

| Lớp | Đường dẫn | Quy tắc |
|---|---|---|
| App composition | `src/app/` | Route, provider, 401 handler, navigation, `safe-redirect.ts`. Được import feature. |
| Layout | `src/layouts/` | `AppShell`, `AuthLayout` nhận props, **không** import feature. |
| Shared UI | `src/components/`, `src/hooks/`, `src/lib/`, `src/config/`, `src/styles/` | Không import `features/` hoặc `app/` (FE1). |
| Transport | `src/api/` | Một client openapi-fetch dùng chung; không import auth feature. |
| Feature | `src/features/<name>/` | Chỉ export qua `index.ts` (FE2, FE3). |

Route do `src/app/router.tsx` định nghĩa, page là component thuần nhận props (`search`, `onSearchChange`). Chi tiết: [frontend-standard](frontend-standard.md).

## Architecture checker

Script: `scripts/check_architecture.py` (stdlib, không phụ thuộc ngoài). Chạy bằng `make check-architecture` và trong CI job `structure-architecture`. Self-test: `scripts/tests/test_check_architecture.py` (14 test) chứng minh checker thực sự fail khi có vi phạm cố ý.

| Mã | Luật | Áp dụng cho |
|---|---|---|
| BE1 | `router.py` không import ORM model, repository hoặc SQLAlchemy | backend |
| BE2 | `service.py` không import FastAPI/Starlette | backend |
| BE3 | `repository.py` không import service, router hoặc HTTP | backend |
| BE4 | `core/`, `shared/`, `db/` không import `domains/` hoặc `api/` (trừ `db/models_registry.py`) | backend |
| BE5 | Domain chỉ dùng domain khác qua package root `app.domains.<other>` | backend |
| BE6 | Model, service, repository không import `app.api` | backend |
| FE1 | `components`, `layouts`, `lib`, `hooks`, `api`, `config`, `styles` không import `features/` hoặc `app/` | frontend |
| FE2 | Feature chỉ import feature khác qua `@/features/<name>` (public index) | frontend |
| FE3 | Feature không import `app/` | frontend |

ESLint (`frontend/eslint.config.js`) có `no-restricted-imports` phản chiếu FE1–FE3, nên lỗi được báo cả trong IDE.

Kết quả hiện tại: checker sạch và 14 self-test pass (theo báo cáo xác minh cục bộ ngày 2026-11-16).

## Quy trình ngoại lệ và ADR

- File `scripts/architecture-allowlist.txt` là danh sách ngoại lệ hẹp, định dạng `<repo-relative path>::<import as written>`.
- Mỗi dòng ngoại lệ **bắt buộc** tham chiếu một ADR trong `docs/adr/`. Hiện file chỉ chứa comment, tức là **không có ngoại lệ nào đang hiệu lực**.
- Quy trình: đề xuất ADR (trạng thái Proposed) → review → Accepted → thêm dòng allowlist. Không coi quyết định trong spec là đã duyệt nếu ADR còn Proposed (spec §18).
- Template ADR theo spec §18: title, status, date, owner, context, alternatives, decision, consequences/tradeoffs, migration/rollback, references.
- ADR khởi tạo: [0001 modular monolith](adr/0001-modular-monolith.md) đến [0008 security/tenant policy](adr/0008-security-tenant-policy.md).

## Liên quan

- [Backend standard](backend-standard.md) — conventions và ví dụ từng layer
- [Frontend standard](frontend-standard.md) — feature, routing, state
- [Database standard](database-standard.md) — data model, migration
- [API standard](api-standard.md) — contract, error, endpoint inventory
- [Security](security.md) — auth, CSRF, RBAC
- [Module guides](modules/) — tài liệu từng domain
