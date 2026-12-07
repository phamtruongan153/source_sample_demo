from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.domains.auth import get_session_revoker
from app.domains.users.service import SessionRevoker, UserService


def get_user_service(
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    revoker: Annotated[SessionRevoker, Depends(get_session_revoker)],
) -> UserService:
    return UserService(db, settings, session_revoker=revoker)
