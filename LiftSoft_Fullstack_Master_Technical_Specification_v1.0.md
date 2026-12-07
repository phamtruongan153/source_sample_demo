# LiftSoft Full-stack Template — Master Technical Specification

| Thuộc tính | Giá trị |
|---|---|
| Repository dự kiến | `LIFT-SOFTWARE-VIETNAM/liftsoft-fullstack-template` |
| Phiên bản tài liệu | 1.0 — 16/11/2026 |
| Trạng thái | Proposed baseline — chờ Leader duyệt trước khi triển khai |
| Đối tượng | PM, DEV, QA, DevOps, AI Agent |
| Stack bắt buộc | Python FastAPI + ReactJS (TypeScript) |
| Kiến trúc | Modular Monolith; monorepo theo từng dự án |
| Hạ tầng mục tiêu | Local Docker Compose; GCP/Cloud Run theo cấu hình từng dự án |

> Tài liệu này là đặc tả đầu vào để triển khai repository mẫu, không phải tuyên bố rằng source code đã được xây dựng hoặc kiểm thử. Các lựa chọn kỹ thuật dưới đây là baseline đề xuất; cần ghi nhận quyết định chính thức trong ADR trước khi phát hành v1.0.

## 0. Cách sử dụng tài liệu

- **MUST**: bắt buộc đáp ứng hoặc có ngoại lệ được Leader phê duyệt bằng ADR.
- **SHOULD**: nên áp dụng, có thể thay đổi khi có lý do cụ thể.
- **MAY**: tùy chọn theo dự án. Không được đưa dependency hoặc chi phí vận hành không cần thiết vào core.
- Mỗi yêu cầu có nhóm mã (ARCH, BE, FE, SEC, DB, API, UI, OPS, QA, TPL, AI, MOD) để truy vết requirement → task → PR → test → nghiệm thu RiseHub.
- Khi triển khai, chuyển từng chương thành tài liệu nhỏ tương ứng trong `docs/`. Không duy trì hai bản quy định mâu thuẫn; Master Spec mô tả baseline, tài liệu chi tiết phải được đồng bộ khi thay đổi.

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu

1. Khởi tạo dự án FastAPI + React mới từ template đã version hóa, chạy local trong ≤ 30 phút đối với DEV đã có công cụ cần thiết và quyền truy cập dependency.
2. Chuẩn hóa kiến trúc, conventions, security, UX, CI/CD, kiểm thử và tài liệu cho nhiều team.
3. Cung cấp các chức năng phổ biến đã hoạt động thực tế, không phải chỉ các thư mục hoặc mock UI.
4. Tách logic nền tảng khỏi nghiệp vụ riêng; cập nhật lỗi bảo mật và quy trình chung không làm ghi đè business code.
5. Giúp Leader, QA, DEV và AI Agent sử dụng cùng definition of done.

### 1.2. Phạm vi v1.0

| Mã | Deliverable | Mức độ |
|---|---|---|
| MOD-01 | Authentication, session, password reset | MUST |
| MOD-02 | User Management | MUST |
| MOD-03 | Role & Permission Management (RBAC) | MUST |
| MOD-04 | Audit Log | MUST |
| MOD-05 | System Settings (chỉ cấu hình runtime không bí mật) | MUST |
| MOD-06 | Sample domain: Product Management CRUD | MUST |
| UI-01 | Login, AppShell, DataTable, Form, Empty/Error/Loading | MUST |
| OPS-01 | Local development, test, staging/production deploy reference | MUST |
| QA-01 | Unit, integration, API, FE component và E2E tests | MUST |
| TPL-01 | Copier generator, release/tag, upgrade thử nghiệm | MUST |
| AI-01 | AGENTS.md, CLAUDE.md, rules/skills/hooks, PR template | MUST |

### 1.3. Ngoài phạm vi core v1

- File/Object Storage, notification, Excel/CSV import/export, background worker/scheduler, webhook integration, SSO/OIDC, multi-tenancy: cung cấp interface hoặc profile khi có yêu cầu dự án, triển khai thành extension đã được test; không tạo module rỗng giả hoàn thành.
- Không yêu cầu migrate các hệ thống Django đang hoạt động sang FastAPI; áp dụng thử trên một dự án mới trước.
- Không bắt buộc microservices, Kubernetes, Redis hoặc Celery cho mọi dự án.
- Không dùng chung database production cho các dự án độc lập. Shared code không đồng nghĩa shared runtime hoặc shared data.

## 2. Nguồn tham khảo và lựa chọn kiến trúc

| Nguồn | Học hỏi / áp dụng |
|---|---|
| [fastapi/full-stack-fastapi-template](https://github.com/fastapi/full-stack-fastapi-template) | Bootstrap full-stack, OpenAPI client, Docker, test, GitHub Actions |
| [zhanymkanov/fastapi-best-practices](https://github.com/zhanymkanov/fastapi-best-practices) | Tổ chức backend theo domain, dependency, convention |
| [benavlabs/FastAPI-boilerplate](https://github.com/benavlabs/FastAPI-boilerplate) | Async SQLAlchemy, worker, rate limit, infrastructure tùy chọn |
| [alan2207/bulletproof-react](https://github.com/alan2207/bulletproof-react) | Feature-based frontend, public interface, test |
| [mantle-bearer/fullstack-fastapi-template](https://github.com/mantle-bearer/fullstack-fastapi-template) | Tham khảo RBAC/session/CSRF và scaffolding; không sao chép auth khi chưa review |
| [lijianqiao/fastapi-admin-v4](https://github.com/lijianqiao/fastapi-admin-v4) | Tham khảo UI quản trị quyền, audit và API guard |
| [copier-org/copier](https://github.com/copier-org/copier) | Template generation và controlled upgrade |

Không repository nào ở trên được coi là nguồn nguyên bản của toàn bộ source tree. Khi lấy code, MUST pin commit/tag, kiểm tra license và giữ attribution/NOTICE theo license. Ghi lại source, commit và file được tái sử dụng trong `docs/adr/` hoặc `THIRD_PARTY_NOTICES.md`; không sử dụng code chưa rõ quyền thương mại.

### 2.1. Technology baseline

| Layer | Lựa chọn đề xuất |
|---|---|
| BE | Python 3.12+ theo minor được duyệt, FastAPI, Pydantic v2, pydantic-settings, uv |
| ORM | SQLAlchemy 2.x async, driver PostgreSQL async được duyệt |
| DB | PostgreSQL, Alembic |
| FE | React, TypeScript strict, Vite, Node.js LTS được duyệt, pnpm |
| UI | Tailwind CSS + shadcn/ui (owned components) |
| Data fetching | TanStack Query; generated OpenAPI SDK |
| Routing | TanStack Router; route composition tại `src/app/` |
| Forms | React Hook Form + Zod |
| BE quality | Ruff, mypy, pytest, HTTPX |
| FE quality | ESLint, Prettier, Vitest, React Testing Library, Playwright |
| Observability | Structured logging, OpenTelemetry/Sentry khi có cấu hình |
| Deployment | Docker Compose, GitHub Actions, Cloud Build/Cloud Run profile, Cloud SQL |
| Generator | Copier, Makefile |

Version policy: chọn phiên bản còn được duy trì sau PoC, pin image digest/tag phù hợp, commit `uv.lock` & `pnpm-lock.yaml`, cài frozen lock ở CI. Không dùng `latest` cho production. Nâng version qua PR, scan CVE và test compatibility; không bịa version mới nhất trong spec.

## 3. Source tree chuẩn (ARCH-01)

```text
liftsoft-fullstack-template/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── core/              # config, security, logging, middleware, exceptions
│   │   ├── db/                # base, session, mixins, models_registry
│   │   ├── shared/            # pagination, generic deps, validation, types
│   │   ├── api/               # v1.py: router composition
│   │   ├── integrations/      # External service adapters
│   │   └── domains/
│   │       ├── auth/
│   │       │   ├── __init__.py # Public interface
│   │       │   ├── router.py
│   │       │   ├── service.py
│   │       │   ├── repository.py
│   │       │   ├── models.py
│   │       │   ├── schemas.py
│   │       │   └── dependencies.py
│   │       ├── users/
│   │       ├── roles/
│   │       ├── audit/
│   │       ├── settings/      # Bổ sung theo MOD-05; khác core/config.py
│   │       └── sample/
│   ├── migrations/
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── api/
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── uv.lock
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── main.tsx
│   │   ├── app/               # App, router, providers, compositions
│   │   ├── layouts/
│   │   ├── components/        # Generic UI primitives
│   │   ├── api/               # Shared HTTP transport, generated SDK
│   │   ├── hooks/             # Generic hooks
│   │   ├── lib/               # Pure helper functions
│   │   ├── config/
│   │   ├── styles/
│   │   └── features/
│   │       ├── auth/
│   │       │   ├── index.ts   # Public exports
│   │       │   ├── api/
│   │       │   ├── hooks/
│   │       │   ├── components/
│   │       │   └── pages/
│   │       ├── users/
│   │       ├── roles/
│   │       ├── audit/
│   │       ├── settings/
│   │       └── sample/
│   ├── e2e/
│   ├── public/
│   ├── index.html
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── playwright.config.ts
│   ├── eslint.config.js
│   └── Dockerfile
├── infrastructure/
│   ├── nginx/
│   ├── cloudbuild/
│   ├── gcp-workflows/
│   └── provision/
├── docs/
│   ├── architecture.md
│   ├── backend-standard.md
│   ├── frontend-standard.md
│   ├── database-standard.md
│   ├── api-standard.md
│   ├── code-standards.md
│   ├── design-system.md
│   ├── ui-quality.md
│   ├── security.md
│   ├── configuration.md
│   ├── deployment.md
│   ├── testing-standard.md
│   ├── template-management.md
│   ├── getting-started.md
│   ├── troubleshooting.md
│   ├── adr/
│   └── modules/
│       ├── _template/
│       ├── auth/
│       ├── users/
│       ├── roles/
│       ├── audit/
│       ├── settings/
│       └── sample/
├── scripts/
│   ├── check-structure.sh
│   ├── setup-local.sh
│   └── seed-*.py
├── .github/
│   ├── workflows/
│   └── pull_request_template.md
├── .claude/
│   ├── rules/
│   ├── skills/
│   └── settings.json
├── compose.yml
├── compose.test.yml
├── .env.example
├── .gitignore
├── AGENTS.md
├── CLAUDE.md
├── copier.yml
├── Makefile
├── CHANGELOG.md
└── README.md
```

Đây là logical tree. Repository generator có thể dùng thư mục template riêng hoặc Jinja files để render; output của Copier phải đúng tree trên (trừ những extension bị tắt). Không copy các credentials, CI secrets, cache hoặc build output từ template.

## 4. Architecture Rules

### 4.1. Backend layer boundaries (ARCH-02)

```mermaid
flowchart TD
    A[API composition] --> B[Domain router]
    B --> C[Domain service]
    C --> D[Repository]
    D --> E[Database]
    C --> F[Integration adapter]
```

| Thành phần | MUST | MUST NOT |
|---|---|---|
| `main.py` | App factory/lifespan, middleware, attach router | Nghiệp vụ, query trực tiếp |
| `core/` | Settings, security primitives, logging, middleware, exception base | Import domain hoặc DB model nghiệp vụ |
| `db/` | Engine/session/base/mixins; registry phục vụ migration | Business logic; trừ registry composition, không import domain |
| `shared/` | Pure helper/dùng chung; generic schema | Phụ thuộc domain |
| `api/v1.py` | Mount public routers theo prefix | Business logic |
| `router.py` | HTTP parsing, dependencies, schema, gọi service, response status | Import ORM model, query DB, commit, chứa nghiệp vụ |
| `service.py` | Nghiệp vụ, orchestration, transaction boundary | Import FastAPI hoặc HTTPException |
| `repository.py` | Persistence, SQLAlchemy queries, flush khi cần | Import service, tự commit hoặc rollback |
| `models.py` | Mapping entity, relationships, constraints | HTTP logic hoặc service |
| `schemas.py` | Pydantic input/output DTO | Trả secret hoặc serialize ORM vô điều kiện |
| `dependencies.py` | Wiring FastAPI dependency / construct service | Business logic |
| `integrations/` | External HTTP adapter, timeout, errors, retry policy | Quyết định nghiệp vụ domain |

### 4.2. Cross-domain (ARCH-03)

- Domain khác chỉ gọi public interface qua `domains/<domain>/__init__.py` hoặc public DTO/service facade được export rõ ràng. Không truy cập repository/model nội bộ của domain khác để bypass business rules.
- Tránh import vòng: dependency direction phải được ghi trong `docs/architecture.md`; nếu cần phối hợp hai domain, tổ chức ở application orchestration service hoặc định nghĩa port/interface và inject implementation tại composition root.
- Foreign key database có thể liên kết bảng khác domain khi cần; registry/migration là ngoại lệ composition, không mở quyền import model tùy ý.
- Không sử dụng `shared/` làm nơi chứa nghiệp vụ không biết đặt ở đâu.
- Với CRUD nhỏ có thể gộp interface không cần thiết; vẫn giữ router → service → persistence, không generate abstraction vô nghĩa. Sample domain là ví dụ đầy đủ.

### 4.3. Transactions (ARCH-04)

- Một AsyncSession mỗi request/work unit, không chia sẻ giữa request hay concurrent tasks. Session lifecycle do `db/session.py` và dependencies quản lý.
- Application service cấp cao nhất sở hữu transaction. Repository chỉ execute/flush; service dùng transaction context rõ ràng để commit một lần khi thành công, rollback khi lỗi.
- Khi user/role/product thay đổi, mutation và audit event tương ứng phải được ghi trong cùng transaction khi cần bảo đảm tính nguyên tử. Lỗi audit persistence của thao tác bắt buộc phải làm mutation rollback.
- Không giữ transaction DB mở trong lúc chờ external network call dài. Khi cần reliable async side effects: extension outbox/worker, idempotency, retry có giới hạn.
- Xử lý conflict bằng DB unique constraint/locking phù hợp; không chỉ dựa vào check ở service.

### 4.4. Enforce tự động (ARCH-05)

CI MUST kiểm tra forbidden imports bằng import-linter hoặc script AST tương đương: router không import models, service không import FastAPI, repository không import service, core/shared không import domains, feature không deep-import feature khác, shared FE không import features. Có test cố ý vi phạm để xác nhận checker thực sự fail. Ngoại lệ phải được allowlist hẹp và có ADR.

## 5. Backend & Database Standards

### 5.1. Backend (BE-01)

- Python: snake_case files/functions/variables; PascalCase classes; type hints cho public interfaces; Ruff format/lint và mypy ở CI.
- Chỉ `core/config.py` đọc biến môi trường thông qua pydantic-settings. Các module nhận typed settings/dependencies; không rải `os.environ`, dotenv load, secret mặc định trong service.
- Dùng async xuyên suốt path I/O; không gọi blocking SDK trong event loop. Tác vụ CPU/dài chuyển sang worker hoặc cơ chế execution phù hợp.
- Error middleware chuyển domain exceptions sang error contract; không nuốt exception hoặc trả stack trace ra client.
- Structured JSON logs: timestamp UTC, severity, service, environment, request_id, route, status, duration_ms; redaction token/password/PII. Không log request body toàn bộ mặc định.
- `/health/live`: process sống, không phụ thuộc DB; `/health/ready`: dependency thiết yếu sẵn sàng, timeout ngắn, không tiết lộ cấu hình. Endpoint health không yêu cầu session nhưng chỉ trả thông tin tối thiểu.

### 5.2. Database (DB-01)

- PostgreSQL riêng theo project và môi trường; dùng schema/database naming có prefix dự án khi cần.
- Tên bảng và cột: snake_case, thống nhất plural table names; PK UUID cho entity exposed ra ngoài (trừ ADR cho ID khác). Foreign key và index theo truy vấn thực tế.
- `created_at`, `updated_at` ở UTC, `timestamptz` cho thời điểm; thời gian hiển thị theo timezone người dùng.
- Tiền và số cần chính xác: `NUMERIC`/Decimal; API biểu diễn decimal bằng string nếu cần bảo toàn độ chính xác. Không dùng float đối với tiền.
- Soft delete chỉ khi nghiệp vụ cần; ghi rõ `deleted_at`, filter mặc định, unique constraint và retention. Không áp dụng vô điều kiện.
- DB constraints bảo vệ unique/FK/check/invariants; index cho FK/query phổ biến và đánh giá query plan trên dữ liệu đại diện.
- Không trả ORM model trực tiếp ra API; DTO response chọn field cụ thể. Load relationship có chủ đích để tránh N+1.

### 5.3. Migration (DB-02)

- Alembic duy nhất quản lý schema, file tại `backend/migrations/`; `models_registry` chỉ import/register model để metadata đầy đủ. Không chạy `create_all()` ở production.
- Migration phải review SQL sinh ra, có test upgrade từ DB sạch và ít nhất từ release trước. Không sửa migration đã phát hành; thêm revision mới.
- Deployment chạy migration một lần bằng job riêng, không chạy đồng thời mỗi Cloud Run instance startup.
- Thay đổi phá vỡ compatibility theo expand → backfill → contract, có backup, kế hoạch rollback app/forward fix data. Không tự downgrade migration destructive khi rollback app.
- Seed idempotent, tách seed system permission với demo data. Demo không xuất hiện production. Admin đầu tiên tạo qua bootstrap có xác thực, không mật khẩu mặc định.

## 6. API Contract (API-01)

### 6.1. Conventions

- Prefix `/api/v1`; resource plural, path kebab-case khi nhiều từ. JSON keys snake_case ở wire format, generated SDK/type phải khớp; nếu map sang camelCase thì thực hiện một lần tại adapter được kiểm thử.
- GET đọc; POST tạo/action; PATCH partial update; DELETE xóa được phép. Operation ID ổn định để SDK không đổi tên tùy tiện.
- Response thành công dùng resource DTO trực tiếp; list dùng envelope dưới đây. DELETE thành công trả 204 không body. Không buộc wrap `{success:true}` mọi response.
- Không cho client chọn arbitrary SQL column: whitelist sort/filter; giới hạn page size mặc định 20, tối đa 100 (có thể cấu hình).
- API version mới chỉ khi breaking change cần duy trì song song; mọi breaking change phải có release note và migration guide.

```json
{
  "data": [{"id": "uuid", "name": "Sample"}],
  "pagination": {"page": 1, "page_size": 20, "total": 100}
}
```

### 6.2. Error contract

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ",
    "details": [{"field": "name", "code": "REQUIRED"}],
    "request_id": "uuid"
  }
}
```

| HTTP | Ý nghĩa |
|---|---|
| 200/201/204 | Thành công, created, no content |
| 400 | Request sai hoặc business input không hợp lệ |
| 401 | Chưa xác thực/session hết hạn |
| 403 | Đã xác thực nhưng thiếu quyền hoặc CSRF không hợp lệ |
| 404 | Không tồn tại/không tiết lộ resource ngoài scope |
| 409 | Unique conflict, concurrent update, business state conflict |
| 422 | Schema validation failure (chuẩn hóa lỗi FastAPI) |
| 429 | Rate limit, có Retry-After khi áp dụng |
| 500/503 | System error/service unavailable, không stack trace |

Machine-readable error code ổn định; FE localize theo code và fallback an toàn. Không đưa token, password, SQL statement, internal host vào error details. Client và server truyền correlation `X-Request-ID` theo validation/giới hạn độ dài.

### 6.3. OpenAPI client (API-02)

- Backend OpenAPI là nguồn contract chính. Export schema và generate TypeScript SDK/types bằng generator đã pin trong CI. Generated output nằm tại `frontend/src/api/generated/`; không sửa tay.
- Dùng một shared transport tại `src/api/` (Axios hoặc transport generator tương thích, chốt sau PoC). Feature API wrap SDK cho query keys/cache và mapping; không tạo nhiều HTTP clients không đồng nhất.
- Commit generated artifacts hoặc generate deterministic ở build; chọn một chiến lược và áp dụng thống nhất. CI check schema/SDK không drift. Không gắn secret trong Vite build.

## 7. Frontend Architecture (FE-01)

```mermaid
flowchart TD
    A[App routing and providers] --> B[Feature public API]
    B --> C[Feature pages and components]
    C --> D[Feature hooks]
    D --> E[Feature API]
    E --> F[Generated SDK and transport]
    C --> G[Shared UI components]
```

- `src/app/`: routes, error boundary, provider/query client, composition of features; page riêng ở `features/<feature>/pages/`, không có `src/pages/` chung.
- `layouts/`: reusable AppShell, AuthLayout; nhận navigation, user view model và callbacks từ composition thay vì import feature.
- `components/`: UI primitives và generic data table, form field, dialog; không import feature. `lib/`: pure utilities; `hooks/`: chỉ generic hook.
- Feature dùng `index.ts` làm public export. Import feature khác chỉ qua public interface được allowlist; nếu cần phối hợp, dùng app composition/callback hoặc shared contract, không deep import.
- TanStack Query quản lý server data, query keys gồm resource + filters + scope; invalidate sau mutation, reset cache khi logout/identity đổi. Không duplicate mọi server data vào global store.
- Local component state cho dialog/form; global state chỉ khi thực sự cần. Auth status là unknown/loading → signed-in/signed-out, tránh redirect flicker.
- TypeScript strict; không dùng `any` trừ adapter có lý do và type guard. Sửa type ở schema/source, không cast để bypass.
- Forms dùng React Hook Form + Zod để UX; backend vẫn validate độc lập. Map server field errors vào form.
- HTTP client chuẩn hóa lỗi; 401 điều hướng qua event/callback từ app composition (transport không import auth feature). 403 hiển thị forbidden; không retry mutation không idempotent tự động.
- Loading, empty, error, success, disabled, forbidden là bắt buộc trên màn hình có dữ liệu. Preserve filters trong URL khi phù hợp.
- Unit/component tests đặt cạnh feature (`*.test.tsx`), E2E tại `frontend/e2e/`. Dùng accessible role/label trước, `data-testid` khi không có locator ổn định; web-first assertion, không arbitrary sleep.

## 8. UI/UX & Design System (UI-02)

| Hạng mục | Tiêu chuẩn v1 |
|---|---|
| Design tokens | Semantic colors, typography, spacing, radius, border, focus; brand có thể config theo dự án |
| Layout | AppShell: sidebar, header, breadcrumb, content; mobile collapse; AuthLayout |
| Navigation | Menu theo quyền, active state, 404 và 403 pages |
| Data table | Search, server pagination, sort, filter, column rendering; giữ query URL phù hợp |
| Forms | Label, required indication, inline error, submit loading, disable double submit |
| Destructive action | Confirmation, nêu rõ đối tượng; error/success feedback |
| Feedback | Skeleton/loading, empty state có hành động, inline error/retry, toast |
| Accessibility | Keyboard, visible focus, semantic controls, label, contrast theo mục tiêu WCAG AA |
| Localization | Không hardcode toàn bộ text trong reusable components; mặc định VN/EN theo project, JP là extension |

Màn hình core: Login, Forgot Password, Reset Password, Profile/Change Password, Dashboard shell, Users, Roles/Permissions, Audit Logs, Settings, Sample list/create/edit/detail, 403, 404. Dashboard chỉ hiển thị metrics thật nếu có, không fake số liệu production. QA kiểm tra desktop và viewport mobile đại diện với bản thiết kế/tokens đã duyệt.

## 9. Authentication, Authorization & Security

### 9.1. Auth decision (SEC-01)

Mặc định v1 browser app sử dụng session server-side (opaque random token, hash lưu DB), cookie HttpOnly + Secure ở HTTPS + SameSite=Lax (cân nhắc Strict theo flow). Cookie chỉ được gửi theo domain/path đã định; FE không lưu access/refresh token trong localStorage. Same-origin qua gateway `/api` giảm CORS complexity. Local HTTP development được phép cấu hình Secure=false riêng, không áp dụng production.

- Token session entropy đủ cao, không log, không trả plaintext DB; rotate session khi login, password/privilege thay đổi theo policy. Expiration đề xuất idle 30 phút, absolute 12 giờ, cấu hình được theo project security review.
- Logout revoke session server-side, clear cookie, reset FE cache. Lock user hoặc đổi password phải revoke session liên quan. Kiểm tra trạng thái user và quyền hiệu lực phía BE.
- Cookie auth MUST dùng CSRF protection cho state-changing requests (token + Origin validation; login/logout được bảo vệ phù hợp). Không coi SameSite là biện pháp duy nhất. CORS allowlist chính xác khi có cross-origin, không wildcard credentials.
- Mật khẩu hash bằng Argon2id thông qua thư viện được duyệt; policy min length và chống common passwords theo risk. Không dùng tự chế cryptography.
- Password reset token hash lưu server-side, one-time, expiry ngắn (đề xuất 15 phút); response forgot-password chung cho email tồn tại/không tồn tại; rate limit theo account/IP phù hợp và log security event không lộ PII.
- Admin v1 khuyến nghị bắt buộc MFA qua SSO/IdP hoặc extension MFA trước production có dữ liệu nhạy cảm. Các dự án cần SSO dùng OIDC authorization code + PKCE và validated issuer/audience/state/nonce, không phát minh OAuth provider.
- JWT/API key cho machine-to-machine là extension có ADR; không trộn browser token flow và session flow không kiểm soát.

### 9.2. RBAC (SEC-02)

- User ↔ role (many-to-many), role ↔ permission (many-to-many); permission code ổn định `<resource>:<action>`: `users:read`, `users:create`, `users:update`, `users:disable`, `roles:manage`, `audit:read`, `sample:delete`.
- Permission definitions seed từ catalogue version-controlled; admin gán permission có sẵn vào role, không tự tạo code không khớp API guard.
- Router sử dụng dependency `require_permission(code)`; default deny; quyền được kiểm tra ở backend cho từng request. Thêm object ownership/scope checks trong service khi cần, không coi RBAC là đủ cho dữ liệu tenant.
- FE dùng permission response từ `/auth/me` để ẩn/disable menu và action cho UX; không phải security boundary. Direct URL/API call vẫn bị từ chối khi thiếu quyền.
- Role assignment/gán permission phải chặn privilege escalation; không cho actor cấp quyền vượt policy quản trị; bảo vệ last active administrator, system role và tài khoản bootstrap.
- Project có nhiều tenant phải triển khai tenant isolation riêng với test cross-tenant IDOR; core v1 single-tenant không tự nhận là an toàn multi-tenant.

### 9.3. Security baseline (SEC-03)

- Secrets qua Secret Manager/runtime env; `.env.example` chỉ placeholder. Commit secret detection, dependency scan BE/FE, container scan, SAST và review auth/authorization trước release.
- TLS production; security headers (CSP phù hợp, nosniff, frame restrictions, HSTS khi đã cấu hình HTTPS), request size limit, trusted proxy config.
- Rate limit login/reset và endpoints nhạy cảm. Production nhiều replica không dùng in-memory limit làm bảo vệ duy nhất; sử dụng gateway hoặc shared backend theo profile.
- SQL injection: bound parameters; XSS: safe rendering, sanitize nếu cho phép HTML; SSRF: validate outbound URLs/allowlist nếu nhận URL từ user; file extension có riêng file validation.
- Swagger docs exposure theo environment/security policy, không chứa secret. PII tối thiểu, retention/delete policy theo yêu cầu dự án và khách hàng.
- Không release với secret leak, known exploitable critical/high issue trong runtime path hoặc failing authorization test; ngoại lệ phải có owner, mitigation, deadline và phê duyệt.

## 10. Common Modules Specification

### 10.1. Data model baseline (MOD-DB)

| Table | Field chính | Ràng buộc |
|---|---|---|
| `users` | id, email, full_name, password_hash, status, created_at, updated_at | normalized email unique, hash không xuất API |
| `roles` | id, code, name, description, is_system, timestamps | code unique, bảo vệ system role |
| `permissions` | id, code, description, timestamps | code unique, catalogue seeded |
| `user_roles` | user_id, role_id | composite unique/FK |
| `role_permissions` | role_id, permission_id | composite unique/FK |
| `sessions` | id, token_hash, user_id, created_at, last_seen_at, expires_at, revoked_at | hash unique, expiry index |
| `password_reset_tokens` | id, token_hash, user_id, expires_at, consumed_at | one-time, hash unique |
| `audit_logs` | id, actor_id nullable, action, resource_type, resource_id, outcome, request_id, occurred_at, metadata_redacted | append-only via application; retention policy |
| `system_settings` | key, value_json, updated_by, updated_at | allowlisted typed keys, không chứa secrets |
| `sample_products` | id, sku, name, description, status, price, timestamps | sku unique, price ≥ 0 |

Table/field cuối cùng cần migration và ERD được duyệt. Audit actor snapshot tối thiểu theo policy để vẫn truy vết khi user bị thay đổi; không dùng cascade delete audit log khi xóa user.

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : assigned
    ROLES ||--o{ USER_ROLES : contains
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : mapped
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS o|--o{ AUDIT_LOGS : acts
```

### 10.2. Authentication (MOD-01)

| Endpoint | Chức năng | Quyền |
|---|---|---|
| POST `/auth/login` | Validate credential, issue session, CSRF bootstrap | Public + rate limit |
| GET `/auth/me` | User profile, effective permissions | Authenticated |
| GET `/auth/csrf` | Obtain CSRF token cho browser flow | Theo session design |
| POST `/auth/logout` | Revoke session | Authenticated + CSRF |
| POST `/auth/forgot-password` | Request reset | Public + rate limit |
| POST `/auth/reset-password` | Consume reset token | Public + rate limit |
| POST `/auth/change-password` | Verify current password + update | Authenticated + CSRF |

Tất cả endpoint bảng ở chương 10 có prefix `/api/v1`. Không mở public signup mặc định; admin tạo/invite user. Nghiệm thu: login đúng/sai, inactive, expired/revoked session, logout, CSRF missing, reset token expired/reused, change password, session revocation đều có positive/negative tests.

### 10.3. Users (MOD-02)

- `GET /users`: search, filter status, pagination; `POST /users`: create/invite; `GET /users/{id}` detail; `PATCH /users/{id}` update profile/status; `PUT /users/{id}/roles` thay role assignments; không hard delete mặc định.
- UI: table, search/filter, create/edit, role assignment, enable/disable confirmation. Tuyệt đối không render password hash. Self-profile qua auth interface riêng.
- Nghiệm thu: duplicate email 409, invalid fields 422, role assignment không vượt quyền, inactive session bị revoke, last admin guard, audit ghi actor/resource.

### 10.4. Roles & permissions (MOD-03)

- `GET /roles`, `POST /roles`, `GET/PATCH /roles/{id}`, `DELETE /roles/{id}` khi chưa được gán và không là system role; `GET /permissions`; `PUT /roles/{id}/permissions`.
- UI: roles list, permission matrix theo resource/action, confirm thay quyền, hiển thị system roles read-only phần được bảo vệ.
- Nghiệm thu: unauthorized APIs 401/403, direct URL không bypass, role in use conflict, quyền thay đổi có hiệu lực theo policy, audit event ghi trước/sau đã redact.

### 10.5. Audit log (MOD-04)

- `GET /audit-logs`, `GET /audit-logs/{id}` với `audit:read`; filter actor, action, date range, resource, outcome; pagination deterministic. Không API update/delete cho client.
- Ghi login success/failure, password reset action, user/role mutation, settings mutation, sample mutations. Failed security events ghi riêng an toàn; event không chứa password/session/token/full sensitive payload.
- UI read-only table/detail; timezone hiển thị có nhãn. Retention và export là project policy/extension, không log không giới hạn.
- Nghiệm thu: audit có request ID, đúng actor/action/time, permission check, transaction rollback test, redaction tests.

### 10.6. System Settings (MOD-05)

- `GET /settings`, `PATCH /settings/{key}`; chỉ allowlist keys có typed validation (ví dụ tên hiển thị, timezone mặc định). Không cho chỉnh DB URL, encryption key hoặc cloud credential từ UI.
- Access control `settings:read`, `settings:update`; ghi audit; settings ảnh hưởng runtime có validation/default rõ ràng.

### 10.7. Sample Product Management (MOD-06)

Mục đích duy nhất: reference implementation cho DEV/AI, không phải nghiệp vụ thương mại đầy đủ.

| Endpoint | Action | Permission |
|---|---|---|
| GET `/sample/products` | List/search/sort/filter | `sample:read` |
| GET `/sample/products/{id}` | Detail | `sample:read` |
| POST `/sample/products` | Create | `sample:create` |
| PATCH `/sample/products/{id}` | Update | `sample:update` |
| DELETE `/sample/products/{id}` | Delete theo rule | `sample:delete` |

- SKU required, unique; name required; description optional; status active/inactive; price decimal không âm. Search SKU/name; whitelist sort `sku`, `name`, `created_at`, `price`; pagination.
- UI list/create/edit/detail/delete; không chỉ demo static. Form validate, optimistic UI chỉ khi an toàn, conflict/error handling, permission-aware action.
- Có migration, seed demo chỉ local/test, service/repository, schema, generated SDK, component, unit/integration/API/E2E và module docs.
- Acceptance: create → list/search → detail → update → delete; duplicate SKU conflict; invalid price; unauthorized read/mutation; audit match; test empty/error/loading.

## 11. External Integration & Optional Modules (BE-02)

- Mỗi adapter tại `integrations/<provider>/` có typed client, timeout rõ, error mapping, auth injection, retry policy và tests bằng mocks/sandbox. Không gọi hệ thống thật trong unit tests.
- Retry chỉ transient errors (network, 429, một số 5xx), exponential backoff/jitter, giới hạn số lần và total deadline; tôn trọng Retry-After. Không retry POST không idempotent nếu provider không hỗ trợ idempotency/kiểm tra duplicate.
- Provider credentials nằm Secret Manager/env, theo least-privilege scopes; OAuth token rotation/encryption policy riêng theo project. Không log external token hoặc dữ liệu khách hàng.
- Worker extension (Celery hoặc managed queue theo ADR): job id, max retries, timeout, idempotency, dead-letter/failed-state, correlation logs, periodic job lock chống duplicate.
- File storage extension: adapter local/GCS, size/type allowlist, malware scan theo risk, access control/signed URL expiry; không ghi file lâu dài vào Cloud Run filesystem.
- Multi-tenant extension: tenant_id, scope tất cả truy vấn, uniqueness theo tenant, cross-tenant tests, migration strategy; module core không tự động chuyển thành multi-tenant.

## 12. Environment & Configuration (OPS-02)

| Environment | Database | Data & deployment |
|---|---|---|
| Local | Compose PostgreSQL | Fake/demo data, mail sandbox |
| Test | Isolated Compose DB | deterministic fixtures, no production secret/network |
| Development | DB riêng | integration branch/preview nếu cần |
| Staging | DB riêng | migration/UAT gần production, sanitized data |
| Production | Cloud SQL/project DB riêng | least privilege, backup, approval |

`.env.example` tối thiểu (giá trị minh họa, không phải secret):

```dotenv
APP_NAME=liftsoft-project
APP_ENV=local
APP_BASE_URL=http://localhost:8080
DATABASE_URL=postgresql+asyncpg://app:CHANGE_ME@db:5432/app
SESSION_SECRET=CHANGE_ME
SESSION_IDLE_MINUTES=30
SESSION_MAX_HOURS=12
COOKIE_SECURE=false
LOG_LEVEL=INFO
CORS_ORIGINS=[]
MAIL_PROVIDER=local
VITE_API_BASE_PATH=/api/v1
```

Config schema phải fail fast khi thiếu required values hoặc production dùng placeholder/insecure flags. `VITE_*` là public client config, không lưu secret. Ưu tiên same-origin API path để build artifact tái sử dụng; runtime public config dùng allowlist khi cần. Không commit `.env`, secret files, production connection strings. Mỗi env có service identity riêng; staging không đọc production data/secret.

## 13. Local Development & DX (OPS-03)

Prerequisites: Git, Docker + Compose, Make (hoặc script tương đương), optional uv/pnpm cho development ngoài container. README ghi supported platforms gồm macOS ARM64/Intel, Linux; Windows nếu POC đã chạy.

| Command | Kết quả kỳ vọng |
|---|---|
| `make setup` | Validate prerequisites, tạo local env nếu chưa có, generate safe secrets, migrate, seed idempotent; không overwrite env hiện có |
| `make dev` | Build/start services, hot reload BE/FE, health check, in URLs |
| `make down` | Dừng services, giữ volumes mặc định |
| `make migrate` | Alembic upgrade theo environment đã xác nhận |
| `make seed` | Seed system data; demo local/test only |
| `make test` | Backend + frontend automated tests với isolated DB |
| `make e2e` | Compose test stack + Playwright, report/artifact |
| `make check` | Format check/lint/type/import boundary/config/SDK drift |
| `make generate-client` | Export OpenAPI và regenerate SDK |

Ports đề xuất: gateway `localhost:8080`, API `8000`, Vite `5173`, chỉ expose DB khi cần local. Compose test dùng project/volume/ports riêng để chạy CI và không đụng DB local. Không đưa lệnh xóa volume vào `make down` hoặc `make setup`; lệnh reset destructive riêng có confirmation và chỉ local/test.

## 14. Infrastructure & Delivery (OPS-04)

### 14.1. Kiến trúc triển khai tham chiếu

```mermaid
flowchart TD
    U[Browser] --> L[HTTPS gateway]
    L -->|UI| F[Frontend Nginx container]
    L -->|API| B[FastAPI Cloud Run]
    B --> D[Cloud SQL PostgreSQL]
    B --> S[Secret Manager]
    B --> X[External services]
    M[Migration job] --> D
```

- Deploy độc lập FE/BE containers cùng gateway/origin. GCP routing thực tế (external load balancer/serverless NEG hoặc gateway phù hợp) cần xác minh và ghi ADR theo hạ tầng khách hàng; Nginx hỗ trợ SPA fallback và `/api` route đúng. Không duplicate pipeline deployment giữa GitHub Actions và Cloud Build.
- Cloud Run: stateless, readiness/liveness phù hợp nền tảng, graceful shutdown; concurrency/CPU/memory/max instances/DB pool dựa trên load test. Giới hạn tổng kết nối Cloud SQL khi scale.
- Cloud SQL: private/authorized connectivity hoặc connector/IAM theo thiết kế được duyệt; TLS, service identity, backups, restore test; application account không dùng superuser ĐB. Migration dùng role riêng nếu cần DDL.
- Secret Manager cấp versioned secrets vào runtime, Workload Identity Federation cho CI khi khả thi, không long-lived service-account key trong repo. Least privilege theo env.
- Cloud Build hoặc GitHub Actions tạo immutable container, scan, push Artifact Registry; release promote cùng image digest sau approval. Project ID, region, service name, DB, domain đều tham số hóa.
- GCP Workflows/gcp-workflows nếu sử dụng làm orchestration backup/restore hoặc operations phải có IAM riêng và dry-run/testing. Native managed backup/CMEK/retention do từng dự án quyết định.

### 14.2. CI/CD workflow

```mermaid
flowchart TD
    A[PR] --> B[Lint type architecture and tests]
    B --> C[Security and build checks]
    C --> D{Leader review and gates}
    D -->|Pass| E[Build immutable images]
    E --> F[Deploy staging migration and smoke]
    F --> G{QA and release approval}
    G -->|Pass| H[Deploy production and verify]
    H --> I[Monitor or rollback app]
```

- PR CI: frozen install, checks, unit/integration/API/component/E2E, migration smoke, dependency and secret scans, image build. Backend/frontend contract drift fail CI.
- Protected branch: required checks + Leader review, CODEOWNERS cho security/core nếu công ty cấu hình. Fork/external PR không truy cập deployment secrets.
- Staging deploy: migration job success → rollout app revision → automated smoke → QA. Production deploy sau approval, backup/compatibility verify; không deployment khi precheck fail.
- Rollback: chuyển traffic về previous known-good revision khi app lỗi; chỉ rollback DB khi đã có migration plan an toàn, ưu tiên forward fix. Document incident owner, rollback command và smoke checks.

### 14.3. Operability (OPS-05)

Monitoring: request count/error rate/p95 latency; DB connection/errors; auth failures/rate limit; job failures khi worker on. Logs và traces correlate request_id, không PII. Health endpoints và smoke checks. Alert owner/routing, threshold và escalation theo mỗi project.

Backup/restore: xác định RPO/RTO do project owner duyệt trước production, bật backup phù hợp, kiểm chứng restore trên environment cô lập và ghi evidence. Không tuyên bố đạt SLA nếu chưa đo. Tài liệu runbook xử lý deploy failure, DB outage, external API outage, secret rotation, incident triage.

## 15. Testing & Quality Gates (QA-01)

| Test layer | Scope | Công cụ |
|---|---|---|
| BE unit | Service rules, validation, permission logic bằng fake repositories | pytest |
| BE integration | Async SQLAlchemy queries, constraints, transaction, migrations trên PostgreSQL thật | pytest |
| API | Request/response/error contract, auth, RBAC, security negative cases | pytest + HTTPX |
| FE unit/component | Form, role-aware UI, states, error handling | Vitest + RTL |
| FE E2E | Login, CRUD, permissions, session expiry; sample flow | Playwright |
| Contract | OpenAPI snapshot/generate drift, backwards compatibility | CI script/generator |
| Security | SAST, dependencies/secret/container scan, negative tests | Approved scanners |
| Deployment | Build, migrate empty/prior release, health/smoke, staging rollout | CI/CD |

- Test naming rõ intent; deterministic fixture, factory data, isolation; không dùng production data, credentials hoặc live external API mặc định.
- Baseline đề xuất ≥80% line coverage đối với core BE/FE business logic mới, đo theo scope rõ; auth/RBAC/transaction critical branches có positive/negative test bắt buộc bất kể coverage. Không giảm threshold để pass PR; ngoại lệ được approve.
- Playwright dùng web-first assertions, role/label locator ưu tiên; tránh hard sleeps và flaky retries che lỗi. Trace/screenshot/report giữ làm CI artifacts có retention và redaction phù hợp.
- All required checks phải pass thật. Không skip security/authorization tests, không giả kết quả. Nếu môi trường giới hạn thì report BLOCKED với reason/evidence và re-run plan.

### 15.1. Release acceptance matrix

| ID | Nghiệm thu | Evidence |
|---|---|---|
| AC-01 | Generate 2 project tên/config khác nhau từ pinned template, không hardcode slug/cloud IDs hoặc secrets | generator logs + diff |
| AC-02 | Fresh setup theo README, local services healthy; ≤30 phút trong điều kiện prerequisites | time/log trên máy DEV đại diện |
| AC-03 | DB migrate empty và previous release; seed chạy hai lần không duplicate | migration/test logs |
| AC-04 | Auth login/reset/logout/revoke/CSRF hoạt động; permission deny đúng | API + E2E reports |
| AC-05 | Users/Roles/Audit/Settings chạy end-to-end; không privilege escalation | tests + screenshots |
| AC-06 | Sample CRUD đầy đủ, generated SDK khớp API, audit đúng | API/FE/E2E evidence |
| AC-07 | BE/FE architecture checker phát hiện intentional forbidden imports | test/log |
| AC-08 | `make check`, `make test`, `make e2e`, image build pass | CI run |
| AC-09 | No exposed secret; scan issue theo security release policy | scanner report |
| AC-10 | Staging deploy/migration/smoke thành công, rollback app rehearsed | deploy/rollback evidence |
| AC-11 | Template update từ v0.1 sang release tiếp theo trên generated sample, business change giữ nguyên hoặc conflict được xử lý | PR diff + tests |
| AC-12 | Tất cả docs/ADR, README, module guide, AI rules đầy đủ và không mâu thuẫn | Leader review |

## 16. Project Generator & Template Lifecycle (TPL-01)

### 16.1. Generator inputs

| Input | Required/default | Rule |
|---|---|---|
| project_name | Required | Display name |
| project_slug | Required | lowercase kebab-case, safe path/repo naming |
| organization | Default LiftSoft GitHub org | Không hardcode trong generated pipeline |
| python/node baseline | From approved template | Pin, không arbitrary unsupported version |
| default_locale | `vi` hoặc theo project | allowlist |
| timezone | `Asia/Ho_Chi_Minh` đề xuất | IANA timezone cho hiển thị |
| authentication | `local` v1 | SSO chỉ selectable khi profile implementation/test đầy đủ |
| deployment_profile | `local` hoặc approved `gcp` | cloud values không chứa credentials |
| include_sample | `true` | disabled chỉ khi không cần reference code trong project |
| optional modules | default false | Chỉ enable extension đã phát hành tương thích; không để stub giả chạy |

RBAC, audit, security gates là core v1, không đưa thành checkbox tắt được. Password/secret không là Copier answers; generate ở setup hoặc runtime secret provider. Validate input tránh shell injection/path traversal. Copier task chạy command phải được review; không bật trust cho template không xác minh.

Flow minh họa (chỉ chạy sau khi repo/tag được phát hành):

```bash
uvx copier copy --vcs-ref v1.0.0 \
  gh:LIFT-SOFTWARE-VIETNAM/liftsoft-fullstack-template ./my-project
cd my-project
make setup
make dev
```

### 16.2. Template vs Shared Packages vs Shared CI (TPL-02)

| Loại | Chứa gì | Cập nhật |
|---|---|---|
| Template | Source scaffold, initial modules, docs | Copier controlled update qua PR |
| Shared Python package (khi ổn định) | Pure helpers, error types/security primitives có API ổn định | Private package version, semver |
| Shared TS package (khi ổn định) | Design tokens/shared utilities có API ổn định; không chứa business features | Private package version |
| Shared CI workflows | Reusable quality/build workflow | Pin approved ref, update qua PR |

V1 ưu tiên template hoạt động và thử upgrade; chỉ extract package sau khi ít nhất hai dự án có reuse thực tế và interface ổn định. Version shared libs không cùng release nhịp với mọi project; mỗi project pin compatible version.

### 16.3. Release and upgrade (TPL-03)

- Git tags SemVer, changelog (added/fixed/security/breaking), compatibility matrix, upgrade guide; owner duyệt release. Maintainer theo dõi dependencies/security và công bố patch theo risk.
- Project lưu `.copier-answers.yml` chứa template version, không chứa secrets. Update thực hiện trên branch sạch, backup/tag commit hiện tại, `copier update`, review diff/conflicts và chạy gates; merge sau Leader review. Không auto-overwrite business code.
- Breaking change có ADR/MAJOR release và migration guide, security patch có advisory và urgency theo severity. Maintain list project/template version để theo dõi adoption, không tự cập nhật production ngoài approval.
- Pilot: cập nhật source nền trên hai generated projects có custom feature khác nhau, kiểm tra custom work vẫn còn, migration/CI pass. Project đã customize sâu có thể áp dụng patch thủ công theo guide.

## 17. AI Agent & GitHub Governance (AI-01)

| Thành phần | Nội dung bắt buộc |
|---|---|
| `AGENTS.md` | Entry point: architecture boundaries, source tree, commands, security, test, DoD, links tới docs |
| `CLAUDE.md` | Hướng dẫn Claude Code bổ sung; trỏ tới AGENTS.md thay vì lặp quy tắc khác nhau |
| `.claude/rules/` | BE/FE/DB/testing/security rules theo phạm vi file |
| `.claude/skills/` | `create-domain`, `create-feature`, `generate-tests`, `review-pr`, `review-security`, `review-ui` |
| `.claude/settings.json` | Hooks lint/check liên quan file; approval cho destructive/deploy; không auto-send data bên ngoài |
| `.github/pull_request_template.md` | RiseHub task ID/link, estimate, actual, nghiệm thu/evidence |

- Agent đọc module spec/ADR và source trước khi thay đổi; no secrets, no hardcoded project IDs, no bypass permission; không sửa unrelated modules. Không thực hiện production deployment/schema destructive nếu chưa được duyệt.
- Agent làm task theo plan → implementation → tests thực chạy → summary/evidence → Leader review. Nếu không chạy test được, report rõ NOT RUN/BLOCKED, không claim pass.
- Với Claude Code, dùng cơ chế auth/subscription được công ty cho phép; không tự thêm paid API fallback hoặc token vào repo. Không commit cấu hình cá nhân/credentials.
- Mỗi task completed phải liên kết hai chiều RiseHub ↔ GitHub PR. DEV dùng commit/PR làm evidence; QA/Design/Confirm/communication attach deliverable file trực tiếp hoặc summary evidence trong PR. Không dùng Google Drive link thay file attachment.

PR template tối thiểu:

```markdown
## RiseHub Task
- Task ID:
- Task Link:

## Estimate
- Hours:

## Actual
- Hours:

## Nghiệm thu
- Nội dung hoàn thành:
- Commit/PR link (DEV):
- Evidence / File attachment (nếu có):
- Test result / CI run:
```

Leader Review comment đúng mẫu đã chốt:

```markdown
## Leader Review

### Comment
- Đánh giá kết quả:
- Vấn đề cần bổ sung (nếu có):
```

Approve/Request changes bằng cơ chế GitHub review, không tạo thêm trường Result hoặc Deliverable Accepted. Không chỉ dựa vào AI review để thay Leader review bắt buộc.

## 18. Documentation Contract

| File | Nội dung |
|---|---|
| `README.md` | Quickstart, prerequisites, commands, URLs, docs index |
| `docs/architecture.md` | Diagram, module boundaries, transaction, dependency rules |
| `docs/backend-standard.md` | BE conventions, layer examples, errors, integrations |
| `docs/frontend-standard.md` | FE features, routing/state/API, tests, public exports |
| `docs/database-standard.md` | Model constraints, migrations, seed, data policy |
| `docs/api-standard.md` | Contract, status codes, pagination, generated client |
| `docs/code-standards.md` | Naming, lint/type, review, mandatory checks |
| `docs/design-system.md` | Tokens/components/layout usage |
| `docs/ui-quality.md` | UI acceptance checklist, a11y/responsive |
| `docs/security.md` | Threat model, auth/CSRF/RBAC, secret handling |
| `docs/configuration.md` | Env table, required/default, safe example |
| `docs/deployment.md` | CI/CD, GCP profile, IAM, migration, rollback, runbook |
| `docs/testing-standard.md` | Test conventions, matrices, quality gates |
| `docs/template-management.md` | Copier inputs, release/update, owners |
| `docs/getting-started.md` | First module walkthrough, local/test setup |
| `docs/troubleshooting.md` | Common failures and safe diagnostics |

Mỗi `docs/modules/<domain>/README.md` phải gồm: mục tiêu, phạm vi/out of scope, use cases, business rules, permissions, schema/ERD, API, UI states, error cases, tests, acceptance, liên quan ADR, owner. `docs/modules/_template/` cung cấp skeleton cùng checklist, sample là bản điền hoàn chỉnh.

ADR template: title/status/date/owner, context, alternatives, decision, consequences/tradeoffs, migration/rollback, references. ADR ban đầu: Modular Monolith; async SQLAlchemy vs SQLModel; session vs JWT/SSO; FE router/state/UI; generated SDK; GCP topology; Copier/shared packages; security/tenant policy. Không coi quyết định trong master spec đã được phê duyệt nếu ADR còn Proposed.

## 19. Implementation Plan & Task Breakdown

| Phase | Task/Output | Dependency | Acceptance |
|---|---|---|---|
| P0 — Decision/PoC | Chạy official template, khảo sát backend/FE/RBAC; ADR, license inventory; chọn supported versions và deployment profile | None | Leader duyệt baseline; ghi lại actual commands/KQ |
| P1 — Foundation | Source tree, settings, async DB, migrations, error contract, health/logging, FE app/shell, Compose/Makefile | P0 | AC-02, AC-03 phần nền, AC-07 |
| P2 — Security/Core | Auth/session/CSRF, users, roles/permissions, audit, settings; UI tương ứng | P1 | AC-04, AC-05 |
| P3 — Sample/DX | Sample full CRUD, SDK generation, generic components, module docs, architecture checks | P1–P2 | AC-06, AC-07 |
| P4 — Quality/Deploy | Test suites, security scanning, protected CI, staging deploy, migration job, smoke/rollback runbook | P1–P3 | AC-08, AC-09, AC-10 |
| P5 — Generator/AI | Copier generation, version/update test, AGENTS/CLAUDE, skill/rule/hook, PR template, docs final | P1–P4 | AC-01, AC-11, AC-12 |
| P6 — Pilot/Release | Generate và triển khai một project thật mới; đo setup time, collect developer/QA feedback, fix gaps, tag v1.0 | P5 | Tất cả AC pass; Leader approval |

Estimate/Actual tạo tại RiseHub cho từng task sau P0 khi scope/infra rõ. Không đưa estimate giả chính xác khi chưa biết nguồn lực và mức tái sử dụng. Phase có thể overlap nhưng release gate không bỏ qua dependency. Task phải có owner, deadline, estimate, deliverable, PR evidence, tiêu chí nghiệm thu rõ.

### 19.1. Definition of Done cho mỗi task

- [ ] Requirement/task ID và scope rõ; có link RiseHub ↔ PR.
- [ ] Code đúng module/interface và architecture rules, không thay đổi unrelated code.
- [ ] API/schema/UI/documentation đồng bộ; migration có review khi liên quan DB.
- [ ] Happy path, negative path, permission/scope checks được test khi applicable.
- [ ] Required CI pass; không secret, scan theo policy.
- [ ] Actual effort, deliverable/evidence attach đúng PR; Leader review/approve.

### 19.2. Definition of Done cho template v1.0

- [ ] Tất cả AC-01 đến AC-12 có evidence; POC và pilot thành công.
- [ ] Không còn critical blockers chưa xử lý; known limitations và extension scope được ghi rõ.
- [ ] Release tag, changelog, lockfiles, license/NOTICE, upgrade guide và owner được xác lập.
- [ ] Team DEV/QA onboarding qua README, tạo module mẫu và thực hiện review thử.
- [ ] Leader phê duyệt architecture, security decisions và release; không tự nhận production-ready chỉ vì Docker chạy.

## 20. Ownership và các quyết định cần chốt

| Role | Trách nhiệm |
|---|---|
| Template Owner/Tech Lead | Kiến trúc, ADR, dependency/security, release |
| BE Owner | Backend domains, DB, security implementation |
| FE Owner | FE architecture, UI design system, SDK integration |
| QA Lead | Acceptance matrix, testing gates, regression/pilot |
| DevOps Owner | GCP profile, IAM, CI/CD, migration, monitoring/restore |
| Project Owner | Version adoption, project-specific configs/requirements, rollout approval |

Các quyết định chốt trước P1/P2: provider/stack version đã support; session policy và MFA requirement; lựa chọn generator/SDK transport; GCP routing/IAM; naming/locale; danh mục permission; target RPO/RTO; pilot project. Nếu dự án yêu cầu khác chuẩn, ghi ADR và phân biệt deviation của dự án với thay đổi core.

## 21. Tài liệu kỹ thuật chính thức cần đối chiếu khi triển khai

- FastAPI: https://fastapi.tiangolo.com/ — dependency, security, testing, OpenAPI.
- SQLAlchemy: https://docs.sqlalchemy.org/ — async session, transaction.
- Alembic: https://alembic.sqlalchemy.org/ — migration patterns.
- React: https://react.dev/ — component/state patterns.
- TanStack Query: https://tanstack.com/query/latest — server state.
- Playwright: https://playwright.dev/ — E2E testing.
- Copier: https://copier.readthedocs.io/ — generate/update workflow.
- Google Cloud Run: https://cloud.google.com/run/docs — deployment/configuration.
- Cloud SQL: https://cloud.google.com/sql/docs/postgres — connection, IAM, backups.
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/ — session, CSRF, password, authorization.

Luôn đối chiếu documentation đúng phiên bản đã pin trong PoC; links tham khảo không thay thế implementation review và security testing.

---

**Kết quả kỳ vọng:** một template có đầy đủ core features, conventions và automation để tạo nhiều repository độc lập; dự án mới bắt đầu từ kiến trúc đã được kiểm chứng, nhưng business code và production data của từng dự án vẫn độc lập.
