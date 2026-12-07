# Verification notes — 2026-11-16

| Check | Result | Evidence |
|---|---|---|
| Backend ruff format/check, mypy --strict | PASS | `make check-backend` |
| Backend tests (19 unit, 7 integration, 59 API) on local PostgreSQL 15 | PASS 85/85, coverage 85 % | `uv run pytest --cov` |
| Migrations from empty DB, seeds twice idempotent, `alembic check` | PASS | pytest session start; manual seed runs |
| Frontend ESLint, tsc, Prettier, Vitest 27, vite build | PASS (warning: chunk > 500 kB) | `make check-frontend`, `pnpm test`, `vite build` |
| Playwright 6 scenarios (desktop + mobile) vs local Vite + API | PASS | `PW_CHANNEL=chrome pnpm exec playwright test` |
| Manual browser walkthrough (all screens, mobile) | PASS after 3 UI fixes | timezone alias, badge wrap, logout aria-label |
| Architecture checker + 14 self-tests (violations detected) | PASS | `make check-architecture` |
| Copier: 2 projects with different identity (AC-01) | PASS — only 6 identity files differ; slug + timezone validation reject bad input; generated project (en, Asia/Tokyo) passes 83 backend tests + architecture check | `uvx copier copy --trust` on a git snapshot |
| Docker image builds, compose dev/test stack, `make test`/`make e2e` in containers | **BLOCKED** | Docker Desktop is signed in with an expired Docker Hub personal access token → every base-image pull returns 401. Re-login to Docker Desktop, then run `make test`, `make e2e`, `make setup && make dev`. |
| GitHub Actions CI run | NOT RUN | no remote repository |
| Staging deploy / rollback (AC-10) | NOT RUN | no GCP project |
| Copier update between two releases (AC-11) | NOT RUN | needs a second tagged release |

Bugs found and fixed during verification: lazy-load MissingGreenlet (eager_defaults), pattern-before-lowercase in role code validation, unsorted permission codes, `/api/v1` prefix in OpenAPI paths (sub-app mount), Chromium timezone alias in select, badge wrapping on mobile, missing aria-label on mobile logout button, architecture checker false positive on `from pkg import Name`, tests hard-coding template defaults (caught by generated project).
