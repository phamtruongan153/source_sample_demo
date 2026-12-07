"""Application exception hierarchy and the HTTP error contract.

Services raise `AppError` subclasses (never FastAPI's HTTPException). The
handlers registered by `register_exception_handlers` translate them into:

    {"error": {"code", "message", "details", "request_id"}}
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.context import get_request_id

logger = logging.getLogger(__name__)


class ErrorDetail(BaseModel):
    model_config = {"extra": "allow"}

    field: str | None = None
    code: str | None = None
    message: str | None = None


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail]
    request_id: str | None


class ErrorResponse(BaseModel):
    """Documented error contract (see docs/api-standard.md)."""

    error: ErrorBody


ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    status: {"model": ErrorResponse} for status in (400, 401, 403, 404, 409, 422, 429)
}


class AppError(Exception):
    status_code = 400
    code = "BAD_REQUEST"
    message = "Yêu cầu không hợp lệ"

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        details: list[dict[str, Any]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.message
        self.code = code or self.code
        self.details = details or []
        self.headers = headers
        super().__init__(self.message)


class BadRequestError(AppError):
    pass


class UnauthenticatedError(AppError):
    status_code = 401
    code = "UNAUTHENTICATED"
    message = "Chưa đăng nhập hoặc phiên đã hết hạn"


class PermissionDeniedError(AppError):
    status_code = 403
    code = "FORBIDDEN"
    message = "Bạn không có quyền thực hiện thao tác này"


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"
    message = "Không tìm thấy dữ liệu"


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"
    message = "Dữ liệu bị xung đột"


class RateLimitedError(AppError):
    status_code = 429
    code = "RATE_LIMITED"
    message = "Quá nhiều yêu cầu, vui lòng thử lại sau"

    def __init__(self, retry_after: int) -> None:
        super().__init__(headers={"Retry-After": str(retry_after)})


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "SERVICE_UNAVAILABLE"
    message = "Dịch vụ tạm thời không khả dụng"


_HTTP_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    413: "PAYLOAD_TOO_LARGE",
    429: "RATE_LIMITED",
}


def error_body(
    code: str, message: str, details: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details or [],
            "request_id": get_request_id(),
        }
    }


def _validation_details(exc: RequestValidationError) -> list[dict[str, Any]]:
    details: list[dict[str, Any]] = []
    for err in exc.errors():
        loc = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path")]
        err_type = str(err.get("type", "invalid"))
        code = "REQUIRED" if err_type == "missing" else err_type.upper().replace(".", "_")
        # Never echo the submitted input back (could contain a password).
        details.append({"field": ".".join(loc) or None, "code": code, "message": err.get("msg")})
    return details


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            error_body(exc.code, exc.message, exc.details),
            status_code=exc.status_code,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            error_body("VALIDATION_ERROR", "Dữ liệu không hợp lệ", _validation_details(exc)),
            status_code=422,
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "HTTP_ERROR")
        return JSONResponse(
            error_body(code, str(exc.detail)), status_code=exc.status_code, headers=exc.headers
        )

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_error", extra={"error_type": type(exc).__name__})
        return JSONResponse(
            error_body("INTERNAL_ERROR", "Lỗi hệ thống, vui lòng thử lại sau"), status_code=500
        )
