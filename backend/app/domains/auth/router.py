from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.config import Settings, get_settings
from app.domains.auth.dependencies import (
    CurrentPrincipal,
    client_ip,
    get_auth_service,
    require_trusted_origin,
)
from app.domains.auth.schemas import (
    ChangePasswordRequest,
    CsrfResponse,
    ForgotPasswordRequest,
    LoginRequest,
    LoginResponse,
    MeRead,
    ResetPasswordRequest,
)
from app.domains.auth.service import AuthService, IssuedSession

router = APIRouter(prefix="/auth", tags=["auth"])

Service = Annotated[AuthService, Depends(get_auth_service)]
AppSettings = Annotated[Settings, Depends(get_settings)]


def _set_session_cookie(response: Response, settings: Settings, issued: IssuedSession) -> None:
    response.set_cookie(
        settings.session_cookie_name,
        issued.token,
        max_age=settings.session_max_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/login", response_model=LoginResponse, dependencies=[Depends(require_trusted_origin)])
async def login(
    data: LoginRequest,
    request: Request,
    response: Response,
    service: Service,
    settings: AppSettings,
) -> LoginResponse:
    issued = await service.login(data.email, data.password, client_ip(request))
    _set_session_cookie(response, settings, issued)
    return LoginResponse(user=await service.me(issued.principal), csrf_token=issued.csrf_token)


@router.get("/me", response_model=MeRead)
async def get_me(principal: CurrentPrincipal, service: Service) -> MeRead:
    return await service.me(principal)


@router.get("/csrf", response_model=CsrfResponse)
async def get_csrf_token(
    _: CurrentPrincipal, request: Request, service: Service, settings: AppSettings
) -> CsrfResponse:
    token = request.cookies[settings.session_cookie_name]
    return CsrfResponse(csrf_token=service.csrf_token(token))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    principal: CurrentPrincipal, response: Response, service: Service, settings: AppSettings
) -> None:
    await service.logout(principal)
    response.delete_cookie(settings.session_cookie_name, path="/")


@router.post(
    "/forgot-password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_trusted_origin)],
)
async def forgot_password(data: ForgotPasswordRequest, request: Request, service: Service) -> None:
    # Same response whether or not the account exists (no enumeration).
    await service.request_password_reset(data.email, client_ip(request))


@router.post(
    "/reset-password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_trusted_origin)],
)
async def reset_password(data: ResetPasswordRequest, request: Request, service: Service) -> None:
    await service.reset_password(data.token, data.new_password, client_ip(request))


@router.post("/change-password", response_model=CsrfResponse)
async def change_password(
    data: ChangePasswordRequest,
    principal: CurrentPrincipal,
    response: Response,
    service: Service,
    settings: AppSettings,
) -> CsrfResponse:
    issued = await service.change_password(principal, data.current_password, data.new_password)
    _set_session_cookie(response, settings, issued)
    return CsrfResponse(csrf_token=issued.csrf_token)
