"""FastAPI application factory.

Run with:  uvicorn app.main:create_app --factory --reload --no-access-log
(`--no-access-log` because this app writes its own access log without query strings.)
"""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, request_id_var
from app.core.security import TokenVerifier
from app.db.clients import close_http_client

logger = logging.getLogger("app.access")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        logger.info("Early Bell API starting (environment=%s)", settings.environment)
        yield
        close_http_client()

    # API docs list every route; never publish them from production, even if ENABLE_DOCS is left on.
    docs = settings.enable_docs and settings.environment != "production"
    app = FastAPI(
        title="Early Bell API",
        version="0.1.0",
        description=(
            "AI-Based Dropout Risk Early Warning System.\n\n"
            "Sign in with Supabase Auth, then send the access token as `Authorization: Bearer <token>`. "
            "Use the **Authorize** button to try endpoints from this page."
        ),
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
        lifespan=lifespan,
    )
    # Everything that needs settings receives these exact settings (important for tests).
    app.dependency_overrides[get_settings] = lambda: settings
    app.state.token_verifier = TokenVerifier(settings)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,  # we use Bearer tokens, not cookies
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        token = request_id_var.set(request_id[:64])
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            elapsed_ms = (time.perf_counter() - started) * 1000
            # Path only: query strings can contain search terms (names).
            logger.info("%s %s %.0fms", request.method, request.url.path, elapsed_ms)
            request_id_var.reset(token)
        response.headers["X-Request-ID"] = request_id[:64]
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        # Responses contain personal data about minors. Never let a shared cache keep them.
        response.headers["Cache-Control"] = "no-store"
        return response

    register_exception_handlers(app)
    app.include_router(api_router)

    @app.get("/health", tags=["Health"], summary="Liveness check")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
