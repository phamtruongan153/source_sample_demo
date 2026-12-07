import uuid
from dataclasses import dataclass
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field

from app.domains.roles import RoleSummary

Password = Annotated[str, Field(min_length=1, max_length=128)]


@dataclass(frozen=True)
class Principal:
    """The authenticated caller for one request (built from a valid session)."""

    session_id: uuid.UUID
    user_id: uuid.UUID
    email: str
    full_name: str
    permissions: frozenset[str]


class LoginRequest(BaseModel):
    email: EmailStr
    password: Password


class MeRead(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    roles: list[RoleSummary]
    permissions: list[str]


class LoginResponse(BaseModel):
    user: MeRead
    csrf_token: str


class CsrfResponse(BaseModel):
    csrf_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: Annotated[str, Field(min_length=10, max_length=200)]
    new_password: Password


class ChangePasswordRequest(BaseModel):
    current_password: Password
    new_password: Password
