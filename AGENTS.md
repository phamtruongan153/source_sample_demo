# AGENTS.md — entry point for AI agents and new contributors

This repository is the **LiftSoft full-stack template**: FastAPI + React (TypeScript), modular monolith, generated per project with Copier. Read this file first, then the linked docs for the area you touch.

## Source tree (where things go)

| Path | Owns | Must not |
|---|---|---|
| `backend/app/main.py` | app factory, middleware, router mount | business logic |
| `backend/app/core/` | config (only place reading env), security primitives, logging, middleware, exceptions | import domains |
| `backend/app/db/` | engine/session, `transactional()`, base, mixins, `models_registry` | business logic |
| `backend/app/shared/` | pagination, generic schemas | domain rules |
| `backend/app/api/` | `v1.py` router composition, health | business logic |
| `backend/app/integrations/<provider>/` | external adapters (timeout, retry, error mapping) | domain decisions |
| `backend/app/domains/<name>/` | `__init__` (public API), router, service, repository, models, schemas, dependencies | deep-import another domain |
| `frontend/src/app/` | routes, providers, composition, nav | — |
| `frontend/src/features/<name>/` | api, hooks, components, pages, `index.ts` public exports | import `@/app` or another feature's internals |
| `frontend/src/{components,layouts,lib,hooks,api,config,styles}/` | shared, generic code | import features/app |

Reference implementation for any new module: **`sample`** (backend `app/domains/sample`, frontend `features/sample`, docs `docs/modules/sample`).

## Architecture rules (enforced by `make check-architecture` + ESLint)

- Router → service → repository → DB. Routers never touch ORM/SQLAlchemy; services never import FastAPI; repositories never commit.
- The top-level service owns the transaction via `async with transactional(session)`; audit events are recorded in the same transaction.
- Cross-domain use only via the other domain's package root (`from app.domains.roles import RoleService`). Coordination goes through ports (see `SessionRevoker`).
- Never return ORM objects from the API; use explicit DTOs. Never expose `password_hash`, tokens or secrets.
- Frontend features expose only `index.ts`; pages are router-agnostic (URL state passed as props from `src/app/router.tsx`).

## Commands

```bash
make setup            # first run: .env with generated secrets, migrate, seed, bootstrap admin
make dev              # http://localhost:8080 (API docs /api/v1/docs, Mailpit :8025)
make check            # format, lint, types, architecture, structure, SDK drift
make test             # backend (real PostgreSQL) + frontend unit/component tests
make e2e              # Playwright against the isolated test stack
make generate-client  # after any API change: export OpenAPI + regenerate TS SDK
```

## Security non-negotiables

- No secrets in code, `.env.example`, Copier answers, logs, tests or fixtures. Only `core/config.py` reads env.
- Every new endpoint: `require_permission("<resource>:<action>")` (default deny); add the code to `roles/catalogue.py` and to tests (positive + 401 + 403).
- Mutations are CSRF-protected automatically through `get_principal`; public unsafe endpoints must use `require_trusted_origin`.
- Do not weaken rate limits, CSRF, session expiry, password policy or audit to make a test pass.

## Definition of Done (per task)

1. Scope matches the RiseHub task; no unrelated changes.
2. Code follows the boundaries above; migration reviewed when DB changes (`alembic check` clean).
3. API/schema/SDK/UI/docs in sync (`make generate-client`, module README updated).
4. Tests for happy path, negative path and permissions actually run and pass — report NOT RUN/BLOCKED honestly otherwise.
5. `make check` and `make test` pass; PR uses `.github/pull_request_template.md`; Leader review approves.

## Agent workflow

Plan → implement → run tests → summarise with evidence (commands + results) → Leader review. Read the module doc and ADRs before changing a module. Never run production deployments or destructive DB operations without explicit approval. Do not add paid API fallbacks or tokens to the repo.

## Docs index

[architecture](docs/architecture.md) · [backend](docs/backend-standard.md) · [frontend](docs/frontend-standard.md) · [database](docs/database-standard.md) · [API](docs/api-standard.md) · [code standards](docs/code-standards.md) · [security](docs/security.md) · [configuration](docs/configuration.md) · [testing](docs/testing-standard.md) · [design system](docs/design-system.md) · [UI quality](docs/ui-quality.md) · [deployment](docs/deployment.md) · [template management](docs/template-management.md) · [getting started](docs/getting-started.md) · [troubleshooting](docs/troubleshooting.md) · [scope guard](docs/scope-guard.md) · [modules](docs/modules/) · [ADRs](docs/adr/)

## Scope guard (phạm vi sửa theo task)

- Mọi thay đổi code phải thuộc một task. Bắt đầu bằng skill `task-create`, không gõ prompt tự do. Chi tiết, luật theo nhánh và các đường lách còn hở: [docs/scope-guard.md](docs/scope-guard.md).
- Chỉ sửa file trong `allow` của `tasks/<task_id>/<task_id>_scope.json` và không đụng `locked_regions` / đoạn `scope:lock-start … scope:lock-end`. Bị chặn thì DỪNG, báo người dùng và đề nghị `task-update`; không lách bằng terminal, script hay công cụ khác.
- Không sửa `.claude/settings.json`, `.claude/hooks/**`, `scripts/scope/**`, `.githooks/**`, `scope.config.json`; không dùng `--no-verify`.
- Codex không có hook: trước khi kết thúc chạy `make scope-check` và hoàn tác mọi file bị báo ngoài phạm vi. Chốt chặn thật là pre-commit và CI.
