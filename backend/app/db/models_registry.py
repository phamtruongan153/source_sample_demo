"""Imports every ORM model so `Base.metadata` is complete for Alembic.

This is the single composition exception allowed to import domain models.
"""

from app.db.base import Base
from app.domains.audit.models import AuditLog
from app.domains.auth.models import PasswordResetToken, UserSession
from app.domains.roles.models import Permission, Role, role_permissions, user_roles
from app.domains.sample.models import Product
from app.domains.settings.models import SystemSetting
from app.domains.users.models import User

__all__ = [
    "AuditLog",
    "Base",
    "PasswordResetToken",
    "Permission",
    "Product",
    "Role",
    "SystemSetting",
    "User",
    "UserSession",
    "role_permissions",
    "user_roles",
]
