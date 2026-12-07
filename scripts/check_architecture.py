#!/usr/bin/env python3
"""Architecture boundary checker (stdlib only). Exit code 1 on violations.

Backend rules (AST over backend/app):
  BE1 router.py must not import ORM models, repositories or SQLAlchemy
  BE2 service.py must not import FastAPI/Starlette (no HTTP concerns in services)
  BE3 repository.py must not import services, routers or FastAPI
  BE4 core/, shared/, db/ must not import domains or app.api (db/models_registry.py excepted)
  BE5 a domain may use another domain only via its package root (app.domains.<other>)
  BE6 models/services/repositories must not import app.api
Frontend rules (import scan over frontend/src, generated SDK excluded):
  FE1 shared layers (components, layouts, lib, hooks, api, config, styles) must not import features or app
  FE2 a feature may import another feature only via its public index (@/features/<name>)
  FE3 features must not import the app composition layer

Narrow exceptions go to scripts/architecture-allowlist.txt as `<path>::<import>`
lines and require an ADR (docs/adr/).

Usage: python3 scripts/check_architecture.py [repo_root]
"""

from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

SHARED_FE = ("components", "layouts", "lib", "hooks", "api", "config", "styles")
FE_IMPORT = re.compile(r"""(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)""")


def _python_imports(path: Path, app_dir: Path) -> list[str]:
    """Imported module paths. `from pkg import name` yields `pkg.name` only when
    `name` is itself a submodule of `pkg` (e.g. `from app.domains.users import models`)."""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    names: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.append(node.module)
            for alias in node.names:
                candidate = app_dir.parent.joinpath(*f"{node.module}.{alias.name}".split("."))
                if candidate.with_suffix(".py").exists() or candidate.is_dir():
                    names.append(f"{node.module}.{alias.name}")
    return names


def check_backend(app_dir: Path) -> list[tuple[str, str, str]]:
    """Return (relative_path, import, rule) violations."""
    violations: list[tuple[str, str, str]] = []
    for path in sorted(app_dir.rglob("*.py")):
        rel = path.relative_to(app_dir.parent).as_posix()
        parts = path.relative_to(app_dir).parts
        imports = _python_imports(path, app_dir)
        domain = parts[1] if parts[0] == "domains" and len(parts) > 2 else None
        filename = parts[-1]

        for name in imports:
            if domain and filename == "router.py":
                if name.startswith("sqlalchemy") or re.match(r"app\.domains\.\w+\.(models|repository)\b", name):
                    violations.append((rel, name, "BE1 router must not use ORM/repository"))
            if domain and filename == "service.py" and name.split(".")[0] in {"fastapi", "starlette"}:
                violations.append((rel, name, "BE2 service must not import FastAPI/Starlette"))
            if domain and filename == "repository.py" and (
                name.split(".")[0] in {"fastapi", "starlette"}
                or re.match(r"app\.domains\.\w+\.(service|router)\b", name)
            ):
                violations.append((rel, name, "BE3 repository must not import service/router/HTTP"))
            if parts[0] in {"core", "shared", "db"} and rel != "app/db/models_registry.py":
                if name.startswith(("app.domains", "app.api")):
                    violations.append((rel, name, "BE4 foundation layer must not import domains/api"))
            if domain:
                match = re.match(r"app\.domains\.(\w+)\.(\w+)", name)
                if match and match.group(1) != domain and match.group(1) in _domains(app_dir):
                    violations.append((rel, name, "BE5 use the other domain's public package root"))
                if filename in {"models.py", "service.py", "repository.py"} and name.startswith("app.api"):
                    violations.append((rel, name, "BE6 domain internals must not import app.api"))
    return violations


_DOMAIN_CACHE: dict[Path, set[str]] = {}


def _domains(app_dir: Path) -> set[str]:
    if app_dir not in _DOMAIN_CACHE:
        root = app_dir / "domains"
        _DOMAIN_CACHE[app_dir] = {p.name for p in root.iterdir() if p.is_dir()} if root.exists() else set()
    return _DOMAIN_CACHE[app_dir]


def _resolve_fe(spec: str, file: Path, src: Path) -> str | None:
    """Normalise an import to a path relative to src ('features/x/...'), or None if external."""
    if spec.startswith("@/"):
        return spec[2:]
    if spec.startswith("."):
        target = (file.parent / spec).resolve()
        try:
            return target.relative_to(src.resolve()).as_posix()
        except ValueError:
            return None
    return None


def check_frontend(src: Path) -> list[tuple[str, str, str]]:
    violations: list[tuple[str, str, str]] = []
    for path in sorted([*src.rglob("*.ts"), *src.rglob("*.tsx")]):
        rel_parts = path.relative_to(src).parts
        if rel_parts[:2] == ("api", "generated"):
            continue
        rel = f"src/{path.relative_to(src).as_posix()}"
        layer = rel_parts[0]
        for match in FE_IMPORT.finditer(path.read_text(encoding="utf-8")):
            spec = match.group(1) or match.group(2)
            target = _resolve_fe(spec, path, src)
            if target is None:
                continue
            tparts = target.split("/")
            if layer in SHARED_FE and tparts[0] in {"features", "app"}:
                violations.append((rel, spec, "FE1 shared code must not import features/app"))
            if layer == "features":
                own = rel_parts[1]
                if tparts[0] == "app":
                    violations.append((rel, spec, "FE3 features must not import app"))
                if tparts[0] == "features" and len(tparts) > 1 and tparts[1] != own:
                    deep = len(tparts) > 2 and tparts[2] not in {"index", "index.ts"}
                    if deep:
                        violations.append((rel, spec, "FE2 use the feature's public index"))
    return violations


def load_allowlist(root: Path) -> set[tuple[str, str]]:
    path = root / "scripts" / "architecture-allowlist.txt"
    entries: set[tuple[str, str]] = set()
    if path.exists():
        for line in path.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "::" in line:
                file, spec = line.split("::", 1)
                entries.add((file.strip(), spec.strip()))
    return entries


def run(root: Path) -> list[str]:
    allow = load_allowlist(root)
    found: list[tuple[str, str, str]] = []
    if (root / "backend" / "app").exists():
        found += [(f"backend/{p}", i, r) for p, i, r in check_backend(root / "backend" / "app")]
    if (root / "frontend" / "src").exists():
        found += [(f"frontend/{p}", i, r) for p, i, r in check_frontend(root / "frontend" / "src")]
    return [f"{p}: imports '{i}' — {r}" for p, i, r in found if (p, i) not in allow]


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    problems = run(root)
    for line in problems:
        print(f"✗ {line}")
    if problems:
        print(f"\n{len(problems)} architecture violation(s). See docs/architecture.md.")
        return 1
    print("✓ architecture boundaries OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
