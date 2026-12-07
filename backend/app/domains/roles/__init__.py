"""Roles & permissions domain public interface."""

from app.domains.roles.catalogue import ADMIN_ROLE_CODE, PERMISSIONS
from app.domains.roles.schemas import RoleGrant, RoleSummary
from app.domains.roles.service import RoleActor, RoleService

__all__ = [
    "ADMIN_ROLE_CODE",
    "PERMISSIONS",
    "RoleActor",
    "RoleGrant",
    "RoleService",
    "RoleSummary",
]
