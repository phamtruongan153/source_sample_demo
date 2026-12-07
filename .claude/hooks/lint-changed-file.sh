#!/usr/bin/env bash
# PostToolUse hook: lint the file Claude just edited. Exit 2 feeds errors back.
set -uo pipefail
file="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))')"
root="$(cd "$(dirname "$0")/../.." && pwd)"
case "$file" in
  "$root"/backend/*.py)
    out="$(cd "$root/backend" && uv run --quiet ruff check "$file" 2>&1)" || { echo "$out" >&2; exit 2; } ;;
  "$root"/frontend/src/*.ts|"$root"/frontend/src/*.tsx)
    out="$(cd "$root/frontend" && pnpm exec eslint "$file" 2>&1)" || { echo "$out" >&2; exit 2; } ;;
esac
exit 0
