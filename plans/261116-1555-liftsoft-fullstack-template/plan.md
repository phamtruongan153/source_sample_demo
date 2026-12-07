# Plan — LiftSoft Full-stack Template (sample implementation)

Status: in progress · Source: `LiftSoft_Fullstack_Master_Technical_Specification_v1.0.md`

## Phases

| # | Phase | Output | Spec ref |
|---|---|---|---|
| 1 | Backend foundation | core/db/shared, error contract, health, logging, Alembic | ARCH-01..05, BE-01, DB-01/02, API-01 |
| 2 | Backend domains | auth (session+CSRF), users, roles/RBAC, audit, settings, sample CRUD | MOD-01..06, SEC-01..03 |
| 3 | Backend tests | unit (fake repos), integration (real PG), API (HTTPX) | QA-01 |
| 4 | Frontend | Vite+React+TS strict, TanStack Router/Query, RHF+Zod, Tailwind owned UI, generated SDK | FE-01, UI-01/02, API-02 |
| 5 | Infra/DX | compose, compose.test, nginx gateway, Dockerfiles, Makefile, setup script, CI workflows, cloudbuild ref | OPS-01..05 |
| 6 | Governance | architecture checker (+ violation tests), copier.yml, AGENTS/CLAUDE, .claude rules/skills, PR template | ARCH-05, TPL-01, AI-01 |
| 7 | Docs | README, docs/*.md per §18, module docs, ADRs | §18 |

## Key decisions (recorded as Proposed ADRs in `docs/adr/`)

- Session cookie (opaque token, sha256 hash in DB) + CSRF synchronizer token = HMAC(SESSION_SECRET, session token) + Origin check.
- Cross-domain: request guards + cross-domain ports live in `app/api/deps.py` (composition root). Domain services never import `app.api`.
- SDK: `openapi-typescript` types + `openapi-fetch` shared transport; generated output committed, CI drift check.
- Architecture checker: `scripts/check_architecture.py` (AST for Python, import scan for TS) with fixture-based violation tests.

## Acceptance

AC items from spec §15.1 that are verifiable locally (AC-03..08, AC-12 partially). AC-01/AC-11 verified via local Copier run; AC-10 (staging) out of local reach — documented only.
