"""Application factory: lifespan, middleware, routers. No business logic."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app.api import health
from app.api.v1 import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import ERROR_RESPONSES, register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import (
    BodySizeLimitMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.db.session import dispose_engine, init_engine

API_PREFIX = "/api/v1"


def _operation_id(route: APIRoute) -> str:
    # Stable operation ids (= handler names) keep the generated SDK predictable.
    return route.name


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.app_name, settings.app_env, settings.log_level)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        init_engine(settings)
        yield
        await dispose_engine()

    docs = settings.api_docs_enabled
    app = FastAPI(
        title=f"{settings.app_name}",
        lifespan=lifespan,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
    )
    register_exception_handlers(app)

    # Order: last added = outermost. Request context wraps everything.
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
            allow_headers=["content-type", "x-csrf-token", "x-request-id"],
        )
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_request_bytes)
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.app_base_url.startswith("https://"))
    app.add_middleware(RequestContextMiddleware)

    app.include_router(health.router)
    app.mount(API_PREFIX, create_api_app(settings, docs))
    return app


def create_api_app(settings: Settings, docs: bool | None = None) -> FastAPI:
    """The versioned public API. Its OpenAPI paths are relative to /api/v1."""
    docs = settings.api_docs_enabled if docs is None else docs
    api = FastAPI(
        title=f"{settings.app_name} API",
        version="1.0.0",
        servers=[{"url": API_PREFIX}],
        generate_unique_id_function=_operation_id,
        openapi_url="/openapi.json" if docs else None,
        docs_url="/docs" if docs else None,
        redoc_url=None,
    )
    register_exception_handlers(api)
    api.include_router(api_router, responses=ERROR_RESPONSES)
    return api
