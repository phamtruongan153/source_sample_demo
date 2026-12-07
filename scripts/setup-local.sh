#!/usr/bin/env bash
# First-time local setup (idempotent, safe to re-run):
#   1. validate prerequisites
#   2. create .env from .env.example with generated secrets (never overwrites)
#   3. build images, run migrations + system seed, demo seed (local only)
#   4. bootstrap the first administrator (no default password)
set -euo pipefail
cd "$(dirname "$0")/.."

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null || fail "Docker is required (https://docs.docker.com/get-docker/)"
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required"
docker info >/dev/null 2>&1 || fail "Docker daemon is not running"
command -v openssl >/dev/null || fail "openssl is required to generate local secrets"

if [[ -f .env ]]; then
  info ".env already exists — keeping it unchanged"
else
  info "Creating .env with generated local secrets"
  db_password="$(openssl rand -hex 24)"
  session_secret="$(openssl rand -base64 48 | tr -d '\n/+=')"
  sed \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${db_password}|" \
    -e "s|^SESSION_SECRET=.*|SESSION_SECRET=${session_secret}|" \
    -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql+asyncpg://app:${db_password}@localhost:5432/app|" \
    .env.example > .env
  chmod 600 .env
fi

grep -q '^POSTGRES_PASSWORD=CHANGE_ME' .env && fail ".env still contains placeholder secrets; fix or delete it and re-run"

info "Building images"
docker compose build

info "Running migrations and system seed"
docker compose run --rm migrate

info "Seeding demo data (local only)"
docker compose run --rm migrate python -m app.cli seed-demo

admin_email="${ADMIN_EMAIL:-admin@example.com}"
if [[ -z "${BOOTSTRAP_ADMIN_PASSWORD:-}" ]]; then
  BOOTSTRAP_ADMIN_PASSWORD="$(openssl rand -base64 18 | tr -d '\n/+=')Aa1"
  generated=1
fi
info "Bootstrapping administrator ${admin_email}"
output="$(docker compose run --rm -e BOOTSTRAP_ADMIN_PASSWORD="${BOOTSTRAP_ADMIN_PASSWORD}" migrate \
  python -m app.cli bootstrap-admin --email "${admin_email}" --full-name "Administrator")"
echo "${output}"
if [[ "${output}" == *"created administrator"* && -n "${generated:-}" ]]; then
  printf '\n\033[1;33mAdmin password (shown once, store it in your password manager):\033[0m %s\n\n' "${BOOTSTRAP_ADMIN_PASSWORD}"
fi

info "Setup complete. Next: make dev  →  http://localhost:8080"
