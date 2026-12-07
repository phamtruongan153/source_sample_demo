# Developer entry points (docs/getting-started.md). Run `make help`.
SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE      := docker compose
TEST_PROJECT := $(shell grep -s '^COMPOSE_PROJECT_NAME=' .env | cut -d= -f2 || echo liftsoft-project)-test
COMPOSE_TEST := docker compose -f compose.test.yml -p $(TEST_PROJECT)
E2E_ADMIN_PASSWORD ?= E2e-Admin-Pass-$(shell date +%s)

.PHONY: help setup dev down logs migrate seed seed-demo test test-backend test-frontend \
        e2e check check-backend check-frontend check-architecture check-structure check-migrations \
        generate-client reset-local hooks scope-test scope-check

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-20s\033[0m %s\n",$$1,$$2}'

setup: ## First-time setup: .env, images, migrate, seed, bootstrap admin
	./scripts/setup-local.sh
	@$(MAKE) hooks

hooks: ## Enable the scope pre-commit hook (.githooks)
	git config core.hooksPath .githooks

scope-test: ## Unit tests of the scope guard
	node --test scripts/scope/scope.test.js

scope-check: ## Check uncommitted changes against the task scope (use with Codex / any tool without hooks)
	node scripts/scope/check-scope.js --worktree

dev: ## Start the stack with hot reload and print URLs
	$(COMPOSE) up -d --build --wait gateway
	@echo ""
	@echo "  App       http://localhost:8080"
	@echo "  API docs  http://localhost:8080/api/v1/docs"
	@echo "  Mailpit   http://localhost:8025"

down: ## Stop services (keeps database volume)
	$(COMPOSE) down

logs: ## Follow logs of all services
	$(COMPOSE) logs -f --tail=100

migrate: ## Apply Alembic migrations + system seed
	$(COMPOSE) run --rm migrate

seed: ## Seed system permissions/roles (idempotent)
	$(COMPOSE) run --rm migrate python -m app.cli seed-system

seed-demo: ## Seed demo roles/products (local/test only)
	$(COMPOSE) run --rm migrate python -m app.cli seed-demo

test: test-backend test-frontend ## Backend + frontend automated tests

test-backend: ## Backend unit/integration/API tests on an isolated PostgreSQL
	$(COMPOSE_TEST) run --rm --build backend-tests; status=$$?; $(COMPOSE_TEST) down -v; exit $$status

test-frontend: ## Frontend unit/component tests (Vitest)
	$(COMPOSE_TEST) run --rm --build --no-deps frontend-tests

e2e: ## Build the test stack and run Playwright against it
	E2E_ADMIN_PASSWORD='$(E2E_ADMIN_PASSWORD)' $(COMPOSE_TEST) up -d --build --wait gateway
	cd frontend && E2E_BASE_URL=http://localhost:18080 E2E_ADMIN_PASSWORD='$(E2E_ADMIN_PASSWORD)' pnpm exec playwright test; \
	  status=$$?; cd .. && $(COMPOSE_TEST) down -v; exit $$status

check: check-structure check-architecture check-backend check-frontend ## All static gates (format, lint, types, architecture, SDK drift)

check-backend:
	cd backend && uv run ruff format --check . && uv run ruff check . && uv run mypy app

check-frontend:
	cd frontend && pnpm exec prettier --check . && pnpm lint && pnpm typecheck
	$(MAKE) --no-print-directory generate-client
	git diff --exit-code -- backend/openapi.json frontend/src/api/generated || \
	  (echo "OpenAPI/SDK drift: commit the regenerated files" && exit 1)

check-migrations: ## ORM models and Alembic migrations in sync (needs the compose DB)
	$(COMPOSE) run --rm migrate alembic check

check-architecture: ## Enforce layer/import boundaries (BE + FE)
	python3 scripts/check_architecture.py && python3 -m unittest discover -s scripts/tests -q

check-structure: ## Verify the standard source tree exists
	./scripts/check-structure.sh

generate-client: ## Export OpenAPI from the backend and regenerate the TS SDK
	cd backend && APP_ENV=test DATABASE_URL=postgresql+asyncpg://unused@localhost/unused SESSION_SECRET=unused \
	  uv run python -m app.cli export-openapi --output openapi.json
	cd frontend && pnpm generate-client

reset-local: ## DESTRUCTIVE: delete local DB volume (asks for confirmation)
	@read -p "This deletes the LOCAL database volume. Type 'reset' to continue: " ans; \
	  [[ "$$ans" == "reset" ]] && $(COMPOSE) down -v || echo "Aborted."
