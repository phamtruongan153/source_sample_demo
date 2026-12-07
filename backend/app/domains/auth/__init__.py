"""Auth domain public interface: guards used by every router + the principal type."""

from app.domains.auth.dependencies import (
    CurrentPrincipal,
    get_mail_sender,
    get_principal,
    get_session_revoker,
    require_permission,
)
from app.domains.auth.schemas import Principal
from app.domains.auth.service import AuthService

__all__ = [
    "AuthService",
    "CurrentPrincipal",
    "Principal",
    "get_mail_sender",
    "get_principal",
    "get_session_revoker",
    "require_permission",
]
