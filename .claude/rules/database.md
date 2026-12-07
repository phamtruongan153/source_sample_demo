---
paths: ["backend/app/**/models.py", "backend/migrations/**"]
---
# Database rules

- snake_case plural tables, UUID PKs, `timestamptz`, `NUMERIC` for money, DB constraints for invariants (unique/check/FK).
- Schema changes only through Alembic: `uv run alembic revision --autogenerate -m "..."`, review the SQL, rename to a stable revision id, then `uv run alembic check`.
- Never edit a released migration; add a new revision. Breaking changes follow expand → backfill → contract.
- Register new models in `app/db/models_registry.py`. Seeds must be idempotent; demo data only for local/test.
