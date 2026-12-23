"""Shared HTTP dependencies, tool wiring and request-scoped database lifecycle."""

import os
from typing import Any
from fastapi import HTTPException, status
from starlette.concurrency import run_in_threadpool
from contextvars import ContextVar
from threading import Lock
from app.application.tools.registry import ToolRegistry
from app.infrastructure.access.access_client import (
    DocumentAccessHttpClient,
    register_document_access_tools,
)
from app.infrastructure.mcp.mcp_client import McpHttpClient, register_default_mcp_tools
from app.infrastructure.search.search_client import (
    DocumentSearchHttpClient,
    register_document_search_tools,
)


def is_agents_enabled() -> bool:
    return os.environ.get("AGENTS_ENABLED", "false").strip().lower() in {"1", "true", "yes"}


def require_agents_enabled() -> None:
    if not is_agents_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AgentOrchestrator está deshabilitado (AGENTS_ENABLED=false).",
        )


def build_default_registry() -> ToolRegistry:
    registry = ToolRegistry()
    mcp_url = os.environ.get("MCP_BASE_URL", "http://knowledge-studio-service:8000/api/v1/mcp")
    register_default_mcp_tools(registry, McpHttpClient(mcp_url))
    search_url = os.environ.get("DOCUMENT_SEARCH_BASE_URL", "http://document-search-service:8000")
    register_document_search_tools(registry, DocumentSearchHttpClient(search_url))
    access_url = os.environ.get("DOCUMENT_ACCESS_BASE_URL", "http://document-access-service:8000")
    register_document_access_tools(registry, DocumentAccessHttpClient(access_url))
    return registry


_sessions: ContextVar[dict[str, Any]] = ContextVar("agent_sessions")
_engine_lock = Lock()


async def session_scope():
    sessions: dict[str, Any] = {}
    token = _sessions.set(sessions)
    try:
        yield
    finally:
        _sessions.reset(token)
        for session in sessions.values():
            await run_in_threadpool(session.close)


def request_session(db_url: str):
    sessions = _sessions.get()
    if db_url not in sessions:
        sessions[db_url] = _get_session_factory(db_url)()
    return sessions[db_url]


_db_engine: Any = None
_db_engine_url: str | None = None
_db_session_factory: Any = None


def probe_database() -> None:
    from sqlalchemy import text

    with _get_session_factory(os.environ["DATABASE_URL"])() as session:
        session.execute(text("SELECT run_id FROM agents.agent_runs LIMIT 0"))


def _get_session_factory(db_url: str):
    with _engine_lock:
        return _ensure_session_factory(db_url)


def _ensure_session_factory(db_url: str):
    global _db_engine, _db_engine_url, _db_session_factory
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    if _db_engine is None or _db_engine_url != db_url:
        if _db_engine is not None:
            _db_engine.dispose()
        _db_engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=int(os.environ.get("DB_POOL_MIN_SIZE", "2")),
            max_overflow=int(os.environ.get("DB_POOL_MAX_SIZE", "8")),
        )
        _db_engine_url = db_url
        _db_session_factory = sessionmaker(bind=_db_engine, autoflush=False, autocommit=False)
    return _db_session_factory


def dispose_db_engine() -> None:
    global _db_engine, _db_engine_url, _db_session_factory
    if _db_engine is not None:
        _db_engine.dispose()
    _db_engine = None
    _db_engine_url = None
    _db_session_factory = None
