---
name: create-domain
description: Scaffold a new backend domain (models, schemas, repository, service, router, dependencies, migration, permissions, tests) following the sample domain. Use when adding a new business module to backend/app/domains.
---
# Create a backend domain

Reference: `backend/app/domains/sample` and `docs/modules/sample/README.md`. Read `docs/backend-standard.md` and `docs/database-standard.md` first.

1. Confirm the module spec (entity fields, rules, permissions) exists in `docs/modules/<name>/README.md` (copy `docs/modules/_template`). Ask if missing.
2. Create `backend/app/domains/<name>/` with `__init__.py` (public exports only), `models.py`, `schemas.py`, `repository.py` (queries + flush), `service.py` (rules + `transactional()` + `AuditService.record`), `dependencies.py`, `router.py` (`require_permission`, `response_model`, unique handler names).
3. Add permission codes `<name>:<action>` to `roles/catalogue.py`; register the model in `db/models_registry.py`; mount the router in `api/v1.py`.
4. `cd backend && uv run alembic revision --autogenerate -m "add <name>"` → review SQL → stable revision id → `uv run alembic upgrade head && uv run alembic check`.
5. Tests: unit (fake repository), integration (constraints/rollback), API (happy, 401, 403, 422, 409, audit). Run `uv run pytest -q`.
6. `make generate-client`, then `make check-architecture`. Report commands and results.
