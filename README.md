# LiftSoft Full-stack Template

Template dự án **FastAPI + React (TypeScript)** theo kiến trúc *modular monolith*, sinh dự án mới bằng **Copier**. Đã có sẵn các module dùng chung chạy thật: đăng nhập/phiên/đặt lại mật khẩu, quản lý người dùng, vai trò & phân quyền (RBAC), nhật ký kiểm toán, cấu hình hệ thống và module mẫu **Sample Products** (CRUD đầy đủ) làm chuẩn tham chiếu.

> Đặc tả gốc: [`LiftSoft_Fullstack_Master_Technical_Specification_v1.0.md`](LiftSoft_Fullstack_Master_Technical_Specification_v1.0.md). Các quyết định kỹ thuật ở trạng thái **Proposed** trong [`docs/adr/`](docs/adr/) — cần Leader duyệt trước khi phát hành v1.0.

## Công nghệ

| Lớp | Lựa chọn |
|---|---|
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 async + asyncpg, Alembic, uv |
| Database | PostgreSQL 17 |
| Frontend | React 19, TypeScript strict, Vite, TanStack Router + Query, React Hook Form + Zod, Tailwind CSS 4 + component tự sở hữu (shadcn-style) |
| API client | OpenAPI → `openapi-typescript` + `openapi-fetch` (commit vào repo, CI kiểm drift) |
| Kiểm thử | pytest + HTTPX, Vitest + Testing Library, Playwright |
| Vận hành | Docker Compose, Nginx gateway, GitHub Actions (CI), Cloud Build → Cloud Run (tham chiếu) |

## Yêu cầu

Git, Docker + Docker Compose v2, Make, openssl. Phát triển ngoài container (tuỳ chọn): uv ≥ 0.11, Node.js 22 + pnpm 11. Hỗ trợ macOS (ARM64/Intel) và Linux.

## Bắt đầu nhanh

```bash
make setup   # tạo .env với secret ngẫu nhiên, build, migrate, seed, tạo admin (mật khẩu in ra 1 lần)
make dev     # khởi động stack có hot reload
```

| URL | Mô tả |
|---|---|
| http://localhost:8080 | Ứng dụng (gateway cùng origin cho UI + `/api`) |
| http://localhost:8080/api/v1/docs | OpenAPI (chỉ local/test/development) |
| http://localhost:8025 | Mailpit — xem email đặt lại mật khẩu |

Tạo dự án mới từ template: xem [docs/template-management.md](docs/template-management.md).

## Lệnh thường dùng

| Lệnh | Kết quả |
|---|---|
| `make setup` | Kiểm tra công cụ, tạo `.env` (không ghi đè), migrate, seed, bootstrap admin |
| `make dev` / `make down` | Bật / tắt stack (giữ volume DB) |
| `make migrate` · `make seed` · `make seed-demo` | Alembic upgrade · seed quyền hệ thống · dữ liệu demo (chỉ local/test) |
| `make test` | Test backend (PostgreSQL thật) + frontend (Vitest) trong container |
| `make e2e` | Dựng stack test cô lập + chạy Playwright |
| `make check` | Format, lint, type, kiến trúc, cấu trúc thư mục, drift OpenAPI/SDK |
| `make generate-client` | Xuất OpenAPI và sinh lại SDK TypeScript |
| `make reset-local` | **Xoá** DB local (hỏi xác nhận) |

## Cấu trúc

```text
backend/    FastAPI app (core, db, shared, api, integrations, domains/*), migrations, tests
frontend/   React app (app, layouts, components, api, features/*), e2e
infrastructure/  nginx gateway, cloudbuild, gcp-workflows, provision
docs/       tiêu chuẩn, module, ADR
scripts/    setup, kiểm tra kiến trúc/cấu trúc, áp identity dự án (Copier)
.claude/    rules, skills, hooks cho Claude Code — xem AGENTS.md
```

## Tài liệu

- Tổng quan & quy tắc cho AI/DEV: [AGENTS.md](AGENTS.md)
- [Bắt đầu & tạo module đầu tiên](docs/getting-started.md) · [Xử lý sự cố](docs/troubleshooting.md)
- Kiến trúc & tiêu chuẩn: [architecture](docs/architecture.md) · [backend](docs/backend-standard.md) · [frontend](docs/frontend-standard.md) · [database](docs/database-standard.md) · [API](docs/api-standard.md) · [code](docs/code-standards.md)
- Bảo mật & cấu hình: [security](docs/security.md) · [configuration](docs/configuration.md)
- UI: [design system](docs/design-system.md) · [UI quality](docs/ui-quality.md)
- Chất lượng & vận hành: [testing](docs/testing-standard.md) · [deployment](docs/deployment.md) · [template management](docs/template-management.md)
- Module: [auth](docs/modules/auth/README.md) · [users](docs/modules/users/README.md) · [roles](docs/modules/roles/README.md) · [audit](docs/modules/audit/README.md) · [settings](docs/modules/settings/README.md) · [sample](docs/modules/sample/README.md) · [mẫu module](docs/modules/_template/README.md)
- Quyết định kiến trúc: [docs/adr/](docs/adr/) · Lịch sử thay đổi: [CHANGELOG.md](CHANGELOG.md) · Bản quyền bên thứ ba: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Trạng thái

Phiên bản `0.1.0` (chưa phát hành). Trạng thái kiểm chứng chi tiết theo AC-01…AC-12: [docs/testing-standard.md](docs/testing-standard.md).
