"""Proves the architecture checker FAILS on intentional violations (stdlib unittest).

Run: python3 -m unittest discover -s scripts/tests
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import check_architecture  # noqa: E402

REPO = Path(__file__).resolve().parents[2]


def write(root: Path, rel: str, content: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


class CheckerCatchesViolations(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        check_architecture._DOMAIN_CACHE.clear()
        for domain in ("users", "orders"):
            write(self.root, f"backend/app/domains/{domain}/__init__.py", "")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def rules(self) -> str:
        return "\n".join(check_architecture.run(self.root))

    def test_router_importing_models(self) -> None:
        write(self.root, "backend/app/domains/users/router.py", "from app.domains.users.models import User\n")
        self.assertIn("BE1", self.rules())

    def test_router_importing_sqlalchemy(self) -> None:
        write(self.root, "backend/app/domains/users/router.py", "from sqlalchemy import select\n")
        self.assertIn("BE1", self.rules())

    def test_service_importing_fastapi(self) -> None:
        write(self.root, "backend/app/domains/users/service.py", "from fastapi import HTTPException\n")
        self.assertIn("BE2", self.rules())

    def test_repository_importing_service(self) -> None:
        write(self.root, "backend/app/domains/users/repository.py", "from app.domains.users.service import X\n")
        self.assertIn("BE3", self.rules())

    def test_core_importing_domain(self) -> None:
        write(self.root, "backend/app/core/thing.py", "import app.domains.users\n")
        self.assertIn("BE4", self.rules())

    def test_cross_domain_deep_import(self) -> None:
        write(self.root, "backend/app/domains/orders/service.py", "from app.domains.users.repository import R\n")
        self.assertIn("BE5", self.rules())

    def test_cross_domain_submodule_via_from_import(self) -> None:
        write(self.root, "backend/app/domains/users/models.py", "")
        write(self.root, "backend/app/domains/orders/service.py", "from app.domains.users import models\n")
        self.assertIn("BE5", self.rules())

    def test_cross_domain_public_root_is_allowed(self) -> None:
        write(self.root, "backend/app/domains/orders/service.py", "from app.domains.users import UserService\n")
        self.assertEqual(self.rules(), "")

    def test_shared_fe_importing_feature(self) -> None:
        write(self.root, "frontend/src/components/x.tsx", 'import { A } from "@/features/users";\n')
        self.assertIn("FE1", self.rules())

    def test_feature_deep_import(self) -> None:
        write(self.root, "frontend/src/features/orders/x.ts", 'import { A } from "@/features/users/api/users-api";\n')
        self.assertIn("FE2", self.rules())

    def test_feature_relative_deep_import(self) -> None:
        write(self.root, "frontend/src/features/users/api/a.ts", "export const a = 1;\n")
        write(self.root, "frontend/src/features/orders/x.ts", 'import { a } from "../users/api/a";\n')
        self.assertIn("FE2", self.rules())

    def test_feature_importing_app(self) -> None:
        write(self.root, "frontend/src/features/orders/x.ts", 'import { r } from "@/app/router";\n')
        self.assertIn("FE3", self.rules())

    def test_allowlist_suppresses_exact_entry(self) -> None:
        write(self.root, "backend/app/domains/users/router.py", "from sqlalchemy import select\n")
        write(self.root, "scripts/architecture-allowlist.txt", "backend/app/domains/users/router.py::sqlalchemy\n")
        self.assertEqual(self.rules(), "")


class RepositoryIsClean(unittest.TestCase):
    def test_current_codebase_has_no_violations(self) -> None:
        check_architecture._DOMAIN_CACHE.clear()
        self.assertEqual(check_architecture.run(REPO), [])


if __name__ == "__main__":
    unittest.main()
