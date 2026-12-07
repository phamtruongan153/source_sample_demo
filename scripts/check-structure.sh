#!/usr/bin/env bash
# Verifies the standard source tree (spec ARCH-01) and that no secrets/build
# output are tracked. Exit 1 when something required is missing.
set -euo pipefail
cd "$(dirname "$0")/.."

required=(
  backend/app/main.py backend/app/core backend/app/db backend/app/shared backend/app/api
  backend/app/integrations backend/migrations backend/tests/unit backend/tests/integration
  backend/tests/api backend/alembic.ini backend/pyproject.toml backend/uv.lock backend/Dockerfile
  frontend/src/main.tsx frontend/src/app frontend/src/layouts frontend/src/components
  frontend/src/api frontend/src/hooks frontend/src/lib frontend/src/config frontend/src/styles
  frontend/e2e frontend/package.json frontend/pnpm-lock.yaml frontend/vite.config.ts
  frontend/playwright.config.ts frontend/eslint.config.js frontend/Dockerfile
  infrastructure/nginx infrastructure/cloudbuild infrastructure/gcp-workflows infrastructure/provision
  docs/adr docs/modules/_template scripts/setup-local.sh .github/workflows
  .github/pull_request_template.md .claude/rules .claude/skills .claude/settings.json
  compose.yml compose.test.yml .env.example .gitignore AGENTS.md CLAUDE.md copier.yml Makefile
  CHANGELOG.md README.md
)
docs=(architecture backend-standard frontend-standard database-standard api-standard code-standards
  design-system ui-quality security configuration deployment testing-standard template-management
  getting-started troubleshooting)
domains=(auth users roles audit settings sample)

missing=0
check() { [[ -e "$1" ]] || { echo "✗ missing: $1"; missing=1; }; }

for path in "${required[@]}"; do check "$path"; done
for doc in "${docs[@]}"; do check "docs/${doc}.md"; done
for d in "${domains[@]}"; do
  check "docs/modules/${d}/README.md"
  for f in __init__ router service repository models schemas dependencies; do
    [[ "$d" == "settings" && "$f" == "repository" ]] || check "backend/app/domains/${d}/${f}.py"
  done
  check "frontend/src/features/${d}/index.ts"
done

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  tracked="$(git ls-files | grep -E '(^|/)\.env$|\.pem$|\.key$|(^|/)node_modules/|(^|/)dist/|\.venv/' || true)"
  if [[ -n "$tracked" ]]; then
    echo "✗ forbidden files are tracked:"; echo "$tracked"; missing=1
  fi
fi

[[ $missing -eq 0 ]] && echo "✓ source tree OK" || exit 1
