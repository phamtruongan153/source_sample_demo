# CLAUDE.md

Project rules for Claude Code live in **[AGENTS.md](AGENTS.md)** — read it first; this file only adds Claude-specific notes and must not contradict it.

- Scoped rules: `.claude/rules/` (backend, frontend, database, testing, security). Load the one matching the files you edit.
- Skills: `.claude/skills/` — `create-domain`, `create-feature`, `generate-tests`, `review-pr`, `review-security`, `review-ui`.
- After editing backend code run `cd backend && uv run ruff check . && uv run mypy app && uv run pytest -q`; after frontend code run `cd frontend && pnpm lint && pnpm typecheck && pnpm test`. Report the actual output; never claim a pass you did not observe.
- After changing an endpoint or schema: `make generate-client` and commit `backend/openapi.json` + `frontend/src/api/generated/`.
- Use the company-approved Claude Code authentication only; never write tokens, keys or personal settings into the repository (`.claude/settings.local.json` is git-ignored).
- Ask before: deleting data/volumes (`make reset-local`), changing migrations that were already released, touching deployment pipelines, or modifying another module than the one in the task.

- Scope guard: mọi thay đổi code thuộc một task (`task-create`); chỉ sửa trong `allow` của `tasks/<task_id>/<task_id>_scope.json`; bị chặn thì dừng và đề nghị `task-update`. Xem [docs/scope-guard.md](docs/scope-guard.md).
