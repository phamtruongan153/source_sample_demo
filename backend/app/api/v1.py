"""Router composition for /api/v1. No business logic here."""

from fastapi import APIRouter

from app.domains.audit.router import router as audit_router
from app.domains.auth.router import router as auth_router
from app.domains.roles.router import router as roles_router
from app.domains.sample.router import router as sample_router
from app.domains.settings.router import router as settings_router
from app.domains.users.router import router as users_router

api_router = APIRouter()
for router in (
    auth_router,
    users_router,
    roles_router,
    audit_router,
    settings_router,
    sample_router,
):
    api_router.include_router(router)
