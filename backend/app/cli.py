"""Operational CLI: seeding and first-admin bootstrap.

    python -m app.cli seed-system            # permissions + system roles (idempotent)
    python -m app.cli seed-demo              # demo roles/products (local/test only)
    python -m app.cli bootstrap-admin --email admin@example.com --full-name "Admin"
    python -m app.cli export-openapi --output openapi.json

The admin password is read from an interactive prompt or the
BOOTSTRAP_ADMIN_PASSWORD env var (runtime secret). There is no default password.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import json
import sys
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import dispose_engine, get_sessionmaker, init_engine, transactional


async def seed_system() -> None:
    from app.domains.roles import RoleService

    async with get_sessionmaker()() as session:
        created = await RoleService(session).sync_catalogue()
    print(f"seed-system: created permissions={created['permissions']} roles={created['roles']}")


async def seed_demo() -> None:
    settings = get_settings()
    if not settings.is_local_like:
        sys.exit("seed-demo is only allowed when APP_ENV is local or test")
    from app.domains.roles.models import Permission, Role
    from app.domains.sample.models import Product

    demo_roles = {
        "editor": ("Biên tập viên", ["sample:read", "sample:create", "sample:update"]),
        "auditor": ("Kiểm toán viên", ["audit:read", "users:read", "roles:read", "settings:read"]),
        "viewer": ("Người xem", ["sample:read"]),
    }
    products = [
        ("DEMO-001", "Bàn phím cơ", "149.00", "active"),
        ("DEMO-002", "Chuột không dây", "39.90", "active"),
        ("DEMO-003", "Màn hình 27 inch", "289.00", "active"),
        ("DEMO-004", "Tai nghe chống ồn", "199.00", "inactive"),
        ("DEMO-005", "Giá đỡ laptop", "29.50", "active"),
    ]
    async with get_sessionmaker()() as session, transactional(session):
        for code, (name, perms) in demo_roles.items():
            if await session.scalar(select(Role).where(Role.code == code)) is None:
                permissions = (
                    await session.scalars(select(Permission).where(Permission.code.in_(perms)))
                ).all()
                role = Role(
                    code=code,
                    name=name,
                    description="Dữ liệu demo (local/test)",
                    permissions=list(permissions),
                )
                session.add(role)
        for sku, name, price, status in products:
            if await session.scalar(select(Product).where(Product.sku == sku)) is None:
                session.add(Product(sku=sku, name=name, price=Decimal(price), status=status))
    print("seed-demo: done")


async def bootstrap_admin(email: str, full_name: str) -> None:
    from app.domains.roles import ADMIN_ROLE_CODE
    from app.domains.roles.models import Role, user_roles
    from app.domains.users import ensure_password_policy
    from app.domains.users.models import User

    settings = get_settings()
    email = email.strip().lower()
    async with get_sessionmaker()() as session:
        admin_role = await session.scalar(select(Role).where(Role.code == ADMIN_ROLE_CODE))
        if admin_role is None:
            sys.exit("Run seed-system first")
        admins = await session.scalar(
            select(func.count())
            .select_from(user_roles)
            .where(user_roles.c.role_id == admin_role.id)
        )
        if admins:
            print("bootstrap-admin: an administrator already exists, nothing to do")
            return
        if await session.scalar(select(User).where(User.email == email)):
            sys.exit("A user with this e-mail already exists")
        secret = settings.bootstrap_admin_password
        password = secret.get_secret_value() if secret else getpass.getpass("Admin password: ")
        ensure_password_policy(password, settings)
        async with transactional(session):
            user = User(email=email, full_name=full_name, password_hash=hash_password(password))
            session.add(user)
            await session.flush()
            await session.execute(
                user_roles.insert().values(user_id=user.id, role_id=admin_role.id)
            )
    print(f"bootstrap-admin: created administrator {email}")


def export_openapi(output: str) -> None:
    from app.core.config import get_settings
    from app.main import create_api_app

    schema = create_api_app(get_settings(), docs=True).openapi()
    Path(output).write_text(json.dumps(schema, indent=2, ensure_ascii=False, sort_keys=True) + "\n")
    print(f"export-openapi: wrote {output}")


async def _run_db(coro_factory: object) -> None:
    init_engine(get_settings())
    try:
        await coro_factory()  # type: ignore[operator]
    finally:
        await dispose_engine()


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("seed-system")
    sub.add_parser("seed-demo")
    boot = sub.add_parser("bootstrap-admin")
    boot.add_argument("--email", required=True)
    boot.add_argument("--full-name", default="Administrator")
    exp = sub.add_parser("export-openapi")
    exp.add_argument("--output", default="openapi.json")
    args = parser.parse_args()

    if args.command == "export-openapi":
        export_openapi(args.output)
    elif args.command == "seed-system":
        asyncio.run(_run_db(seed_system))
    elif args.command == "seed-demo":
        asyncio.run(_run_db(seed_demo))
    elif args.command == "bootstrap-admin":
        asyncio.run(_run_db(lambda: bootstrap_admin(args.email, args.full_name)))


if __name__ == "__main__":
    main()
