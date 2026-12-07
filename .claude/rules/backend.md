---
paths: ["backend/app/**/*.py"]
---
# Backend rules

- Layering: router (HTTP only) → service (business rules, `transactional()`) → repository (queries, flush only) → models. See docs/backend-standard.md.
- Raise `AppError` subclasses from `app.core.exceptions` with a stable `code`; never `HTTPException` in services.
- Use another domain only via its package root `app.domains.<name>`; extend its `__init__.py` if you need more.
- Async all the way; no blocking SDK calls in request paths; no network I/O inside an open DB transaction.
- Settings only through `get_settings()` / DI; never `os.environ`.
- Every endpoint: `require_permission(...)`, explicit `response_model`, handler name = stable operationId.
- Mutations record an audit event (`AuditService.record`) inside the same transaction; never put secrets in metadata.
