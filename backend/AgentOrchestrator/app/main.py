"""FastAPI entrypoint for optional AgentOrchestrator (AG-004 / AG-005), gated by AGENTS_ENABLED."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import json
import os
from typing import Any

from app.application.graph.code_mode_node import (
    describe_readonly_tool,
    is_code_mode_enabled,
    discover_readonly_tools,
)
from app.application.health_service import run_deep_health_check
from app.config.security import require_agent_user
from app.interfaces.api.v1.runs_routes import router as runs_router
from app.interfaces.api.v1.runtime import (
    build_default_registry,
    dispose_db_engine,
    is_agents_enabled,
    probe_database,
    require_agents_enabled,
)
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    try:
        yield
    finally:
        dispose_db_engine()


app = FastAPI(title="Blandskron Agent Orchestrator API", version="1.0.0", lifespan=_lifespan)
_cors_raw = os.environ.get("CORS_ORIGINS", '["http://localhost:3000","http://127.0.0.1:3000"]')
try:
    _cors_origins = json.loads(_cors_raw) if isinstance(_cors_raw, str) else ["http://localhost:3000"]
except ValueError:
    _cors_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(runs_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": error["loc"], "type": error["type"], "msg": error["msg"]}
        for error in exc.errors()
    ]})


@app.middleware("http")
async def private_responses(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "agents_enabled": is_agents_enabled(),
        "code_mode_enabled": is_code_mode_enabled(),
    }


@app.get("/api/v1/health/deep")
def deep_health(user: dict[str, Any] = Depends(require_agent_user)) -> dict[str, Any]:
    report = run_deep_health_check(
        agents_enabled=is_agents_enabled(),
        code_mode_enabled=is_code_mode_enabled(),
        db_probe=probe_database if os.getenv("DATABASE_URL", "").strip() else None,
    )
    report["checked_by_tenant"] = user["active_tenant_id"]
    return report


@app.get("/api/v1/agents/tools")
def list_tools(user: dict[str, Any] = Depends(require_agent_user)) -> dict[str, Any]:
    require_agents_enabled()
    registry = build_default_registry()
    return {"tenant_id": user["active_tenant_id"], "tools": registry.list_specs()}


@app.get("/api/v1/agents/tools/search")
def search_tools(
    q: str = Query(default="", max_length=160),
    user: dict[str, Any] = Depends(require_agent_user),
) -> dict[str, Any]:
    require_agents_enabled()
    registry = build_default_registry()
    return {
        "tenant_id": user["active_tenant_id"],
        "query": q,
        "tools": discover_readonly_tools(registry, q),
    }


@app.get("/api/v1/agents/tools/{tool_name}")
def describe_tool(
    tool_name: str,
    user: dict[str, Any] = Depends(require_agent_user),
) -> dict[str, Any]:
    require_agents_enabled()
    registry = build_default_registry()
    spec = describe_readonly_tool(registry, tool_name)
    if spec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Herramienta '{tool_name}' no encontrada en la lista autorizada.",
        )
    return {"tenant_id": user["active_tenant_id"], "tool": spec}

