import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints

from app.shared.schemas import ORMReadModel

# Normalise first (pattern constraints run before `to_lower`).
RoleCode = Annotated[
    str,
    StringConstraints(pattern=r"^[a-z][a-z0-9_-]{1,49}$"),
    BeforeValidator(lambda v: v.strip().lower() if isinstance(v, str) else v),
]
RoleName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class PermissionRead(ORMReadModel):
    id: uuid.UUID
    code: str
    description: str


class RoleSummary(ORMReadModel):
    id: uuid.UUID
    code: str
    name: str
    is_system: bool


class RoleGrant(RoleSummary):
    """Role plus its permission codes (used by other domains for escalation checks)."""

    permission_codes: list[str]


class RoleRead(RoleSummary):
    description: str
    permission_codes: list[str]
    user_count: int = 0
    created_at: datetime
    updated_at: datetime


class RoleCreate(BaseModel):
    code: RoleCode
    name: RoleName
    description: Annotated[str, Field(max_length=500)] = ""
    permission_codes: list[str] = Field(default_factory=list, max_length=200)


class RoleUpdate(BaseModel):
    name: RoleName | None = None
    description: Annotated[str | None, Field(max_length=500)] = None


class RolePermissionsUpdate(BaseModel):
    permission_codes: list[str] = Field(max_length=200)
