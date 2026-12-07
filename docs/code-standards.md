# Code standards

> Trạng thái: đối chiếu với `Makefile`, `backend/pyproject.toml`, `frontend/package.json`, `frontend/.prettierrc.json`, `frontend/eslint.config.js`, `.github/workflows/ci.yml` và `.github/pull_request_template.md` ngày 2026-11-16.

Tài liệu này là chuẩn chung cho cả backend và frontend: đặt tên, công cụ lint/format/type, các lệnh bắt buộc, checklist review và quy ước commit. Các quy tắc kiến trúc nằm ở [architecture](architecture.md); các quy tắc riêng từng bên nằm ở [backend-standard](backend-standard.md) và [frontend-standard](frontend-standard.md).

## Contents

- [Đặt tên](#đặt-tên)
- [Công cụ theo từng phía](#công-cụ-theo-từng-phía)
- [Lệnh bắt buộc](#lệnh-bắt-buộc)
- [Checklist review](#checklist-review)
- [Commit và PR](#commit-và-pr)
- [Definition of Done](#definition-of-done)

## Đặt tên

| Đối tượng | Backend (Python) | Frontend (TypeScript/React) |
|---|---|---|
| File | `snake_case.py` (`sample/service.py`) | `kebab-case.ts(x)` (`product-form.tsx`, `use-session.ts`) |
| Thư mục | `snake_case` (`domains/`, `integrations/mail/`) | `kebab-case` (`features/sample/`, `components/ui/`) |
| Hàm, biến | `snake_case` | `camelCase` |
| Class, type, component | `PascalCase` (`ProductService`, `SkuTakenError`) | `PascalCase` (`ProductListPage`, `ApiError`) |
| Hằng số module | `UPPER_SNAKE_CASE` (`DEFAULT_PAGE_SIZE`) | `UPPER_SNAKE_CASE` hoặc `camelCase` cho config (`PROJECT_DISPLAY_NAME`, `env`) |
| Query key factory | — | `camelCase` + `Keys` (`productKeys`) |
| Permission code | `resource:action` | Giống backend |
| Error code | `UPPER_SNAKE_CASE` (`SKU_TAKEN`) | Giống backend |
| Đường dẫn API | kebab-case, số nhiều (`/audit-logs`) | — |
| JSON key | `snake_case` ở wire | Giữ `snake_case` trong type sinh từ OpenAPI |

Quy tắc:

- Tên phải nói rõ ý định. Tránh `data2`, `tmp`, `handle`. Tên test mô tả hành vi mong đợi, ví dụ `test_permission_denied_without_sample_create`.
- Không đặt số thứ tự, mã phase, mã finding hay tên audit trong tên file, tên hàm, tên test, comment hay commit message. Giải thích invariant hoặc hành vi trực tiếp.
- File mới dùng tên mô tả, tránh các tên chung như `utils.ts`, `helpers.py`, `common.tsx` nếu không có ranh giới rõ ràng.

## Công cụ theo từng phía

### Backend

| Mục đích | Công cụ | Cấu hình |
|---|---|---|
| Format | Ruff format | `backend/pyproject.toml`, `line-length = 100` |
| Lint | Ruff check | Bộ luật `E`, `F`, `W`, `I`, `B`, `UP`, `S`, `ASYNC`, `RUF` |
| Type | mypy | `strict = true`, plugin `pydantic.mypy`, `exclude = ["migrations/"]` |
| Test | pytest + pytest-cov, `asyncio_mode = "auto"` | `[tool.pytest.ini_options]` |
| Coverage | pytest-cov | `source = ["app"]`, bỏ `app/cli.py` |
| Migration | Alembic `check` | Không có drift giữa model và migration |
| Dependency | uv, khóa trong `uv.lock` | CI dùng `uv sync --frozen` |

Ghi chú: mypy strict với `migrations/` bị loại trừ. File migration được review thủ công (xem [database-standard](database-standard.md#migrations-workflow)).

### Frontend

| Mục đích | Công cụ | Cấu hình |
|---|---|---|
| Format | Prettier + `prettier-plugin-tailwindcss` | `frontend/.prettierrc.json`, `printWidth: 100` |
| Lint | ESLint flat config với `typescript-eslint` strict, `react-hooks`, `react-refresh` | `frontend/eslint.config.js` |
| Type | `tsc -b --noEmit` | `tsconfig` (strict), TypeScript 6.0.3 |
| Test | Vitest + Testing Library + jsdom | `frontend/vite.config.ts` |
| E2E | Playwright | `frontend/playwright.config.ts` |
| SDK | openapi-typescript | `pnpm generate-client` |

Quy tắc lint đáng chú ý (ngoài bộ recommended và strict):

- `@typescript-eslint/no-explicit-any`: **error**. Chỉ dùng `any` ở adapter có lý do và có type guard. Sửa type ở schema hoặc nguồn, không ép kiểu để lách.
- `@typescript-eslint/consistent-type-imports`: **error**. Dùng `import type` cho type-only.
- `no-console`: **error**, trừ `warn` và `error`.
- `react-refresh/only-export-components`: cảnh báo.
- `no-restricted-imports`: enforce FE1–FE3 (xem [architecture](architecture.md#architecture-checker)).

### Kiểm tra kiến trúc và cấu trúc

| Mục đích | Lệnh | Ghi chú |
|---|---|---|
| Cây thư mục chuẩn | `./scripts/check-structure.sh` | ARCH-01 |
| Import boundary BE/FE | `python3 scripts/check_architecture.py` | Kèm `python3 -m unittest discover -s scripts/tests` |

## Lệnh bắt buộc

Các lệnh dưới đây lấy từ `Makefile`. Chạy từ repo root.

| Lệnh | Làm gì | Khi nào |
|---|---|---|
| `make check` | `check-structure`, `check-architecture`, `check-backend`, `check-frontend` (gồm SDK drift) | Trước mọi PR |
| `make test` | `test-backend` (PostgreSQL thật, stack test) + `test-frontend` (Vitest) | Trước mọi PR |
| `make e2e` | Dựng stack test, chạy Playwright, dọn volume | Khi đổi luồng người dùng hoặc auth |
| `make generate-client` | Xuất OpenAPI, sinh lại SDK | Sau mỗi đổi endpoint hoặc schema |
| `make check-architecture` | Import boundary | Khi thêm file hoặc import mới |

Bên trong `make check`:

- `check-backend`: `ruff format --check`, `ruff check`, `mypy app`, `alembic check`.
- `check-frontend`: `prettier --check .`, `pnpm lint`, `pnpm typecheck`, rồi `generate-client` và `git diff --exit-code -- backend/openapi.json frontend/src/api/generated`.

Chạy trực tiếp khi lặp nhanh (không qua Docker):

```bash
cd backend && uv run ruff format --check . && uv run ruff check . && uv run mypy app && uv run pytest -q
cd frontend && pnpm lint && pnpm typecheck && pnpm test
```

`CLAUDE.md` yêu cầu báo cáo kết quả thực tế của các lệnh này. Không ghi "pass" khi chưa quan sát được.

## Checklist review

Dùng khi review PR. Mục nào không áp dụng thì ghi rõ "N/A" trong PR.

**Kiến trúc**

- [ ] Code đúng layer: router không query DB, service không import FastAPI, repository không commit.
- [ ] Cross-domain chỉ qua package root; không deep import.
- [ ] Frontend feature chỉ export qua `index.ts`; shared code không import feature.
- [ ] Không thêm allowlist mới nếu không có ADR.

**Bảo mật và quyền**

- [ ] Mọi endpoint mới có `require_permission("<resource>:<action>")`; code đã có trong `roles/catalogue.py`.
- [ ] Endpoint public unsafe dùng `require_trusted_origin`.
- [ ] Không log secret, token, password, PII. Không echo input trong `details`.
- [ ] Không nới rate limit, CSRF, session expiry, password policy hoặc audit để test pass.

**Dữ liệu và API**

- [ ] Migration đã review; revision id ổn định; không sửa migration đã phát hành.
- [ ] DTO response chọn field tường minh; không trả ORM object.
- [ ] Sort và filter qua whitelist; `page_size` ≤ 100.
- [ ] Đã chạy `make generate-client` và commit artifact.
- [ ] Error code mới đã có trong i18n (`error.<CODE>`).

**Test**

- [ ] Có happy path, negative path và trường hợp 401/403 cho endpoint mới.
- [ ] Test không gọi hệ thống thật, không dùng dữ liệu production.
- [ ] Không dùng `sleep` cố định trong E2E; không retry để che flaky test.

**Frontend**

- [ ] Có đủ trạng thái loading, empty, error, forbidden khi có dữ liệu.
- [ ] Form có server error mapping (`applyServerErrors`).
- [ ] Không dùng `any` không có lý do.

**Tài liệu**

- [ ] Module guide, `docs/api-standard.md` hoặc tài liệu liên quan đã cập nhật nếu hành vi đổi.

## Commit và PR

- Commit theo **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `ci:`...). Commit tập trung vào một thay đổi.
- Không đưa tham chiếu công cụ AI vào commit message.
- Không commit `.env`, file secret, token, private key hay credential. `.gitignore` đã loại `.env` và `.env.*` trừ `.env.example`.
- Repo hiện **không có** hook tự kiểm tra định dạng commit (không có commitlint hay husky). Đây là quy ước được review thủ công.
- PR dùng `.github/pull_request_template.md`. PR cần điền link RiseHub và bằng chứng chạy kiểm tra.
- Branch được bảo vệ cần required checks và Leader review (spec §14.2). CODEOWNERS cho phần security/core là tùy cấu hình công ty; repo chưa có file CODEOWNERS.

## Definition of Done

Theo spec §19.1, áp dụng cho mỗi task:

- [ ] Requirement hoặc task ID và scope rõ; có link RiseHub ↔ PR.
- [ ] Code đúng module, đúng interface và architecture rules; không đổi code không liên quan.
- [ ] API, schema, UI và documentation đồng bộ; migration đã review khi liên quan DB.
- [ ] Happy path, negative path và kiểm tra quyền/scope đã được test khi áp dụng.
- [ ] CI bắt buộc pass; không secret; scan theo policy.
- [ ] Bằng chứng (effort thực tế, kết quả lệnh) đính kèm PR; Leader review và approve.

Với template, DoD v1.0 (spec §19.2) là tập điều kiện riêng và được theo dõi ở [template-management](template-management.md).

## Liên quan

- [Architecture](architecture.md)
- [Backend standard](backend-standard.md)
- [Frontend standard](frontend-standard.md)
- [Testing standard](testing-standard.md)
- [Getting started](getting-started.md)
