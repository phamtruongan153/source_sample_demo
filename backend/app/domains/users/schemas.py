import uuid
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints

from app.domains.roles import RoleSummary

FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]


class UserStatus(StrEnum):
    ACTIVE = "active"
    DISABLED = "disabled"


class UserRead(BaseModel):
    """Never contains the password hash."""

    id: uuid.UUID
    email: str
    full_name: str
    status: UserStatus
    last_login_at: datetime | None
    roles: list[RoleSummary]
    created_at: datetime
    updated_at: datetime


class UserCreate(BaseModel):
    email: EmailStr
    full_name: FullName
    password: Annotated[str, Field(min_length=1, max_length=128)]
    role_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)


class UserUpdate(BaseModel):
    full_name: FullName | None = None
    status: UserStatus | None = None


class UserRolesUpdate(BaseModel):
    role_ids: list[uuid.UUID] = Field(max_length=50)


@dataclass(frozen=True)
class UserAccount:
    """Credential view handed to the auth domain (internal, never serialised)."""

    id: uuid.UUID
    email: str
    full_name: str
    status: str
    password_hash: str

    @property
    def is_active(self) -> bool:
        return self.status == UserStatus.ACTIVE
