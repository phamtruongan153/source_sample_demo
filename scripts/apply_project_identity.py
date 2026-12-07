#!/usr/bin/env python3
"""Apply project identity to a generated project (Copier post-copy/update task).

Rewrites ONLY an allowlisted set of identity locations; business code is never
touched. Inputs are validated (no shell is involved: Copier runs this with an
argument list). Idempotent: running twice yields the same files.

    python3 scripts/apply_project_identity.py --name "Acme Portal" --slug acme-portal \
        --locale vi --timezone Asia/Ho_Chi_Minh
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from zoneinfo import available_timezones

ROOT = Path(__file__).resolve().parents[1]
SLUG = re.compile(r"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$")
LOCALES = {"vi", "en"}


def validate(args: argparse.Namespace) -> None:
    errors = []
    if not SLUG.fullmatch(args.slug) or len(args.slug) > 50:
        errors.append("project_slug must be lowercase kebab-case (max 50 chars)")
    if not 1 <= len(args.name) <= 100 or any(c in args.name for c in '"\\<>`$\n'):
        errors.append("project_name must be 1-100 chars without quotes, backslashes, <>, ` or $")
    if args.locale not in LOCALES:
        errors.append(f"default_locale must be one of {sorted(LOCALES)}")
    if args.timezone not in available_timezones():
        errors.append("timezone must be a valid IANA timezone")
    if errors:
        sys.exit("Invalid generator input:\n  - " + "\n  - ".join(errors))


def replace_line(path: Path, pattern: str, replacement: str) -> None:
    text = path.read_text(encoding="utf-8")
    new, count = re.subn(pattern, replacement, text, count=1, flags=re.MULTILINE)
    if count != 1:
        sys.exit(f"Identity anchor not found in {path.relative_to(ROOT)}: {pattern}")
    path.write_text(new, encoding="utf-8")


def apply(args: argparse.Namespace) -> None:
    name_json = json.dumps(args.name, ensure_ascii=False)  # safe quoted literal for py/ts
    (ROOT / "backend/app/core/project.py").write_text(
        '"""Project identity defaults (rewritten by the Copier generator for each project).\n\n'
        'Runtime values live in system settings / environment; these are only defaults.\n"""\n\n'
        f"PROJECT_DISPLAY_NAME = {name_json}\n"
        f'DEFAULT_LOCALE = "{args.locale}"\n'
        f'DEFAULT_TIMEZONE = "{args.timezone}"\n',
        encoding="utf-8",
    )
    (ROOT / "frontend/src/config/project.ts").write_text(
        "/** Project identity defaults (rewritten by the Copier generator for each project). */\n"
        f"export const PROJECT_DISPLAY_NAME = {name_json};\n"
        f'export const DEFAULT_LOCALE = "{args.locale}";\n'
        f'export const DEFAULT_TIMEZONE = "{args.timezone}";\n',
        encoding="utf-8",
    )
    env_example = ROOT / ".env.example"
    replace_line(env_example, r"^APP_NAME=.*$", f"APP_NAME={args.slug}")
    replace_line(env_example, r"^COMPOSE_PROJECT_NAME=.*$", f"COMPOSE_PROJECT_NAME={args.slug}")
    replace_line(ROOT / "frontend/index.html", r"<title>.*</title>", f"<title>{args.name}</title>")
    replace_line(ROOT / "frontend/index.html", r'<html lang="[a-z]+">', f'<html lang="{args.locale}">')
    replace_line(ROOT / "README.md", r"^# .*$", f"# {args.name}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True)
    parser.add_argument("--slug", required=True)
    parser.add_argument("--locale", required=True)
    parser.add_argument("--timezone", required=True)
    args = parser.parse_args()
    validate(args)
    apply(args)
    print(f"apply_project_identity: {args.slug} ({args.locale}, {args.timezone})")


if __name__ == "__main__":
    main()
