"""Active AI provider router (Groq vs local Ollama) and controlled Ollama model pulls (KIAM-F1-T02)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import os
import threading
from time import monotonic, time
from typing import Any
import urllib.error
from urllib.parse import urlsplit
import urllib.request
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext
from app.domain.ai_integrations import (
    get_integration_row,
    get_or_create_integration_row,
    rate_limiter,
    resolve_target_tenant_id,
)
from app.domain.audit import record_audit_log
from app.infrastructure.database.connection import Database

logger = logging.getLogger("app.ollama")

AI_ROUTER_PROVIDER = "ai_router"
OLLAMA_PROVIDER = "ollama"
DEFAULT_OLLAMA_MODEL = "llama3.2:3b"
DEFAULT_OLLAMA_PARAMS = {
    "max_tokens": 1024,
    "temperature": 0.2,
    "timeout_seconds": 120,
}

APPROVED_OLLAMA_MODELS = (
    {
        "id": "gemma2:2b",
        "label": "Gemma 2 2B (Ultraligero CPU)",
        "size_gb": 1.6,
        "min_ram_gb": 4,
        "description": "Rápido en CPU con baja memoria; ideal para equipos modestos.",
    },
    {
        "id": "qwen2.5:3b",
        "label": "Qwen 2.5 3B (Recomendado español CPU)",
        "size_gb": 1.9,
        "min_ram_gb": 6,
        "description": "Excelente equilibrio entre comprensión en español y velocidad en CPU.",
    },
    {
        "id": "llama3.2:3b",
        "label": "Llama 3.2 3B (Equilibrado CPU)",
        "size_gb": 2.0,
        "min_ram_gb": 6,
        "description": "Modelo generalista compacto y estable para consultas documentales.",
    },
    {
        "id": "phi3:mini",
        "label": "Phi-3 Mini 3.8B",
        "size_gb": 2.2,
        "min_ram_gb": 6,
        "description": "Buena precisión en razonamiento estructurado sobre documentos técnicos.",
    },
    {
        "id": "mistral:7b",
        "label": "Mistral 7B (Alta calidad, requiere más RAM)",
        "size_gb": 4.1,
        "min_ram_gb": 10,
        "description": "Mayor calidad de síntesis; recomendado en equipos con 12+ GB de RAM.",
    },
)
APPROVED_MODEL_IDS = frozenset(item["id"] for item in APPROVED_OLLAMA_MODELS)
ALLOWED_OLLAMA_HOSTS = frozenset({"ollama", "127.0.0.1", "localhost", "host.docker.internal"})
PULL_TIMEOUT = 1800
PUBLIC_PROGRESS_FIELDS = (
    "model",
    "status",
    "percent",
    "completed_bytes",
    "total_bytes",
    "detail",
    "updated_at",
)


def get_default_ollama_base_url() -> str:
    return os.environ.get("OLLAMA_BASE_URL", "http://ollama:11434").rstrip("/")


def validate_ollama_base_url(base_url: str | None) -> str:
    default_url = get_default_ollama_base_url()
    raw = (base_url or default_url).strip().rstrip("/")
    parsed = urlsplit(raw)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("URL de Ollama inválida.")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("La URL de Ollama no puede incluir credenciales.")
    host = parsed.hostname.lower()
    configured_host = urlsplit(default_url).hostname
    allowed = set(ALLOWED_OLLAMA_HOSTS)
    if configured_host:
        allowed.add(configured_host.lower())
    if host not in allowed:
        raise ValueError("Solo se permiten endpoints locales autorizados para Ollama (ollama / localhost / 127.0.0.1).")
    return raw


def _ollama_http_json(
    method: str, base_url: str, path: str, payload: dict[str, Any] | None = None, timeout: int = 10
) -> tuple[int, dict]:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{base_url}{path}", data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            return resp.status, json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(raw) if raw.strip() else {}
        except ValueError:
            parsed = {"error": raw[:200]}
        return exc.code, parsed


def _public_progress(state: dict[str, Any]) -> dict[str, Any]:
    result = {key: state[key] for key in PUBLIC_PROGRESS_FIELDS}
    elapsed = time() - datetime.fromisoformat(str(state["updated_at"])).timestamp()
    if state.get("status") == "downloading" and elapsed > PULL_TIMEOUT:
        result.update(status="error", detail="Descarga interrumpida. Vuelve a intentarlo.")
    return result


def _save_progress(database: Database, integration_id: str, state: dict[str, Any]) -> bool:
    with database.session() as session:
        row = session.execute(
            text(
                "SELECT config FROM public.tenant_integrations WHERE integration_id = :integration_id FOR UPDATE"
            ),
            {"integration_id": integration_id},
        ).mappings().first()
        if row is None:
            return False
        config = dict(row["config"] or {})
        downloads = dict(config.get("downloads") or {})
        current = downloads.get(state["model"], {})
        if current.get("job") != state["job"]:
            return False
        downloads[state["model"]] = {**state, "updated_at": datetime.now(timezone.utc).isoformat()}
        config["downloads"] = downloads
        session.execute(
            text(
                "UPDATE public.tenant_integrations SET config = CAST(:config AS jsonb) WHERE integration_id = :integration_id"
            ),
            {"config": json.dumps(config), "integration_id": integration_id},
        )
        session.commit()
        return True


def _stream_pull(database: Database, integration_id: str, base_url: str, state: dict[str, Any]) -> None:
    request = urllib.request.Request(
        f"{base_url}/api/pull",
        data=json.dumps({"name": state["model"], "stream": True}).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/x-ndjson"},
        method="POST",
    )
    try:
        next_write = 0.0
        with urllib.request.urlopen(request, timeout=PULL_TIMEOUT) as response:
            for line in response:
                if not line.strip():
                    continue
                event = json.loads(line)
                if not isinstance(event, dict) or event.get("error"):
                    break
                if event.get("status") == "success":
                    state.update(status="completed", percent=100, detail="Modelo descargado y listo.")
                    _save_progress(database, integration_id, state)
                    return
                if monotonic() < next_write:
                    continue
                total = max(0, int(event.get("total") or 0))
                done = max(0, int(event.get("completed") or 0))
                state.update(
                    total_bytes=total,
                    completed_bytes=done,
                    percent=min(99, done * 100 // total) if total else 0,
                    detail="Descargando modelo…",
                )
                if not _save_progress(database, integration_id, state):
                    return
                next_write = monotonic() + 2
        raise ValueError("Incomplete download")
    except (OSError, ValueError, TypeError, OverflowError):
        state.update(status="error", detail="No se completó la descarga. Vuelve a intentarlo.")
        _save_progress(database, integration_id, state)


def _run_ollama_pull(database: Database, integration_id: str, base_url: str | None, state: dict[str, Any]) -> None:
    with database.session() as lock_session:
        locked = lock_session.execute(
            text("SELECT pg_try_advisory_lock(hashtextextended(:job, 0))"),
            {"job": state["job"]},
        ).scalar_one()
        if not locked:
            return
        try:
            row = lock_session.execute(
                text(
                    """
                    SELECT tenant_id, config
                    FROM public.tenant_integrations
                    WHERE integration_id = :integration_id AND provider = :provider
                    """
                ),
                {"integration_id": integration_id, "provider": OLLAMA_PROVIDER},
            ).mappings().first()
            if row is None:
                return
            config = dict(row["config"] or {})
            current = (config.get("downloads") or {}).get(state["model"], {})
            if current.get("job") != state["job"] or current.get("status") != "downloading":
                return

            resolved_url = base_url
            if resolved_url is None:
                if current.get("resumed") or _public_progress(current)["status"] == "error":
                    state.update(status="error", detail="Descarga interrumpida. Vuelve a intentarlo.")
                    _save_progress(database, integration_id, state)
                    return
                try:
                    resolved_url = validate_ollama_base_url(config.get("base_url") or get_default_ollama_base_url())
                    if resolved_url != current.get("destination"):
                        raise ValueError("Destination mismatch")
                except ValueError:
                    state.update(status="error", detail="Revisa el acceso y el servidor antes de reintentar.")
                    _save_progress(database, integration_id, state)
                    return
                state.update(resumed=True, detail="Reanudando descarga…")
                if not _save_progress(database, integration_id, state):
                    return

            _stream_pull(database, integration_id, resolved_url, state)
        finally:
            lock_session.execute(
                text("SELECT pg_advisory_unlock(hashtextextended(:job, 0))"),
                {"job": state["job"]},
            )


def resume_interrupted_pulls(database: Database) -> None:
    """One bounded startup pass. Never starts an unsolicited model download."""
    try:
        with database.session() as session:
            rows = session.execute(
                text(
                    """
                    SELECT integration_id, config
                    FROM public.tenant_integrations
                    WHERE provider = :provider AND config ? 'downloads'
                    """
                ),
                {"provider": OLLAMA_PROVIDER},
            ).mappings().all()
            pending: list[tuple[str, dict[str, Any]]] = []
            for row in rows:
                downloads = (row["config"] or {}).get("downloads") or {}
                for model, state in downloads.items():
                    if (
                        model in APPROVED_MODEL_IDS
                        and isinstance(state, dict)
                        and state.get("model") == model
                        and state.get("status") == "downloading"
                        and state.get("actor")
                        and state.get("job")
                    ):
                        pending.append((str(row["integration_id"]), dict(state)))
        for integration_id, state in pending:
            _run_ollama_pull(database, integration_id, None, state)
    except Exception:
        logger.warning("Interrupted Ollama pull recovery skipped due to startup error.", exc_info=True)


def serialize_ollama_settings(integration: dict[str, Any] | None) -> dict[str, Any]:
    config = dict((integration.get("config") if integration else None) or {})
    params = {**DEFAULT_OLLAMA_PARAMS, **(config.get("params") or {})}
    updated_at = integration.get("updated_at") if integration else None
    updated_iso = updated_at.isoformat() if isinstance(updated_at, datetime) else (str(updated_at) if updated_at else None)
    return {
        "provider": OLLAMA_PROVIDER,
        "enabled": bool(integration and integration.get("status") == "ENABLED"),
        "base_url": config.get("base_url") or get_default_ollama_base_url(),
        "model": config.get("model") or DEFAULT_OLLAMA_MODEL,
        "params": params,
        "last_check": config.get("last_check"),
        "updated_at": updated_iso,
    }


def get_active_ai_provider(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_integration_row(session, tenant_id, AI_ROUTER_PROVIDER)
    active = ((row.get("config") or {}).get("active_provider") if row else None) or "groq"
    return {"active_provider": active, "available_providers": ["groq", "ollama"]}


def patch_active_ai_provider(
    session: Session, principal: PrincipalContext, active_provider: str
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_or_create_integration_row(
        session,
        tenant_id,
        AI_ROUTER_PROVIDER,
        default_status="ENABLED",
        default_config={"active_provider": active_provider},
    )
    config = {**(row.get("config") or {}), "active_provider": active_provider}
    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            UPDATE public.tenant_integrations
            SET status = 'ENABLED',
                config = CAST(:config AS jsonb),
                updated_by_user_id = :actor,
                updated_at = :now
            WHERE integration_id = :integration_id
            """
        ),
        {
            "config": json.dumps(config),
            "actor": principal.principal_id,
            "now": now,
            "integration_id": row["integration_id"],
        },
    )

    if active_provider == OLLAMA_PROVIDER:
        ollama_row = get_or_create_integration_row(
            session,
            tenant_id,
            OLLAMA_PROVIDER,
            default_status="ENABLED",
            default_config={
                "base_url": get_default_ollama_base_url(),
                "model": DEFAULT_OLLAMA_MODEL,
                "params": dict(DEFAULT_OLLAMA_PARAMS),
            },
        )
        if ollama_row.get("status") != "ENABLED":
            session.execute(
                text(
                    """
                    UPDATE public.tenant_integrations
                    SET status = 'ENABLED',
                        updated_by_user_id = :actor,
                        updated_at = :now
                    WHERE integration_id = :integration_id
                    """
                ),
                {
                    "actor": principal.principal_id,
                    "now": now,
                    "integration_id": ollama_row["integration_id"],
                },
            )

    record_audit_log(
        session,
        action="ai_provider_switch",
        resource_type="tenant_integration",
        resource_id=row["integration_id"],
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"active_provider": active_provider},
    )
    session.commit()
    return {"active_provider": active_provider, "available_providers": ["groq", "ollama"]}


def get_ollama_settings(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_integration_row(session, tenant_id, OLLAMA_PROVIDER)
    return serialize_ollama_settings(row)


def patch_ollama_settings(
    session: Session,
    principal: PrincipalContext,
    *,
    base_url: str | None = None,
    model: str | None = None,
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    validated_base_url: str | None = None
    if base_url is not None:
        try:
            validated_base_url = validate_ollama_base_url(base_url)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from None

    row = get_or_create_integration_row(
        session,
        tenant_id,
        OLLAMA_PROVIDER,
        default_status="ENABLED",
        default_config={
            "base_url": get_default_ollama_base_url(),
            "model": DEFAULT_OLLAMA_MODEL,
            "params": dict(DEFAULT_OLLAMA_PARAMS),
        },
    )
    cfg = dict(row.get("config") or {})
    if validated_base_url is not None:
        cfg["base_url"] = validated_base_url
    if model is not None:
        cfg["model"] = model
    if params is not None:
        clean_params = {k: v for k, v in params.items() if v is not None}
        cfg["params"] = {**DEFAULT_OLLAMA_PARAMS, **(cfg.get("params") or {}), **clean_params}

    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            UPDATE public.tenant_integrations
            SET status = 'ENABLED',
                config = CAST(:config AS jsonb),
                updated_by_user_id = :actor,
                updated_at = :now
            WHERE integration_id = :integration_id
            """
        ),
        {
            "config": json.dumps(cfg),
            "actor": principal.principal_id,
            "now": now,
            "integration_id": row["integration_id"],
        },
    )
    record_audit_log(
        session,
        action="ai_ollama_settings_write",
        resource_type="tenant_integration",
        resource_id=row["integration_id"],
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"model": cfg.get("model"), "base_url": cfg.get("base_url")},
    )
    session.commit()
    updated = get_integration_row(session, tenant_id, OLLAMA_PROVIDER)
    return serialize_ollama_settings(updated)


def list_ollama_models(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_integration_row(session, tenant_id, OLLAMA_PROVIDER)
    base_url = validate_ollama_base_url(
        ((row.get("config") or {}).get("base_url") if row else None) or get_default_ollama_base_url()
    )
    try:
        code, body = _ollama_http_json("GET", base_url, "/api/tags", timeout=5)
        if code != 200:
            return {
                "reachable": False,
                "installed": [],
                "catalog": list(APPROVED_OLLAMA_MODELS),
                "reason": f"Ollama respondió HTTP {code}.",
            }
        installed = [
            {
                "name": item.get("name", ""),
                "size_bytes": int(item.get("size") or 0),
                "modified_at": item.get("modified_at"),
            }
            for item in (body.get("models") or [])
            if isinstance(item, dict) and item.get("name")
        ]
        return {
            "reachable": True,
            "installed": installed,
            "catalog": list(APPROVED_OLLAMA_MODELS),
            "reason": None,
        }
    except Exception:
        return {
            "reachable": False,
            "installed": [],
            "catalog": list(APPROVED_OLLAMA_MODELS),
            "reason": (
                "Ollama no está accesible en este momento. Levanta el perfil local con: "
                "docker compose -f docker/docker-compose.yml -f docker/compose/ollama.yml --profile local-llm up -d"
            ),
        }


def start_ollama_pull(
    session: Session, database: Database, principal: PrincipalContext, model_id: str
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    retry_after = rate_limiter.consume("ai-ollama-pull", principal.principal_id, 5)
    if retry_after > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas solicitudes de descarga. Espera un minuto.",
            headers={"Retry-After": str(retry_after)},
        )
    if model_id not in APPROVED_MODEL_IDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MODEL_NOT_APPROVED", "detail": "Modelo no autorizado."},
        )

    row = get_or_create_integration_row(session, tenant_id, OLLAMA_PROVIDER, default_status="DISABLED", default_config={})
    config = dict(row.get("config") or {})
    base_url = validate_ollama_base_url(config.get("base_url") or get_default_ollama_base_url())
    downloads = dict(config.get("downloads") or {})
    current = downloads.get(model_id)
    if current and _public_progress(current)["status"] == "downloading":
        return _public_progress(current)

    state = {
        "job": str(uuid4()),
        "model": model_id,
        "status": "downloading",
        "actor": principal.principal_id,
        "destination": base_url,
        "percent": 0,
        "completed_bytes": 0,
        "total_bytes": 0,
        "detail": "Iniciando descarga desde Ollama...",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    downloads[model_id] = state
    config["downloads"] = downloads
    session.execute(
        text(
            "UPDATE public.tenant_integrations SET config = CAST(:config AS jsonb) WHERE integration_id = :integration_id"
        ),
        {"config": json.dumps(config), "integration_id": row["integration_id"]},
    )
    record_audit_log(
        session,
        action="ai_ollama_pull",
        resource_type="tenant_integration",
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"model": model_id},
    )
    session.commit()

    worker = threading.Thread(
        target=_run_ollama_pull,
        args=(database, str(row["integration_id"]), base_url, state.copy()),
        daemon=True,
    )
    worker.start()
    return _public_progress(state)


def get_ollama_pull_status(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_integration_row(session, tenant_id, OLLAMA_PROVIDER)
    downloads = (row.get("config") or {}).get("downloads", {}) if row else {}
    return {"downloads": [_public_progress(item) for item in downloads.values()]}


def test_ollama_connection(
    session: Session, principal: PrincipalContext, model_override: str | None = None
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    row = get_or_create_integration_row(
        session,
        tenant_id,
        OLLAMA_PROVIDER,
        default_status="ENABLED",
        default_config={
            "base_url": get_default_ollama_base_url(),
            "model": DEFAULT_OLLAMA_MODEL,
            "params": dict(DEFAULT_OLLAMA_PARAMS),
        },
    )
    session.commit()
    cfg = dict(row.get("config") or {})
    base_url = validate_ollama_base_url(cfg.get("base_url") or get_default_ollama_base_url())
    model = (model_override or cfg.get("model") or DEFAULT_OLLAMA_MODEL).strip()
    checked_at = datetime.now(timezone.utc).isoformat()

    result_code = "ok"
    reason = None
    try:
        code, body = _ollama_http_json(
            "POST",
            base_url,
            "/v1/chat/completions",
            payload={
                "model": model,
                "messages": [{"role": "user", "content": "ping"}],
                "max_tokens": 4,
                "temperature": 0.0,
            },
            timeout=30,
        )
        if code != 200:
            result_code = "model" if code == 404 else "provider_error"
            reason = f"Ollama respondió HTTP {code}."
        elif not isinstance(body, dict) or not body.get("choices"):
            result_code = "provider_error"
            reason = "El modelo no devolvió una respuesta."
    except Exception:
        result_code = "network"
        reason = "No se pudo conectar con el servidor local de Ollama."

    current = get_integration_row(session, tenant_id, OLLAMA_PROVIDER, for_update=True)
    if current and current["updated_at"] == row["updated_at"]:
        updated_cfg = dict(current.get("config") or {})
        updated_cfg["last_check"] = {"at": checked_at, "result": result_code, "reason": reason}
        session.execute(
            text(
                """
                UPDATE public.tenant_integrations
                SET config = CAST(:config AS jsonb), updated_at = :now
                WHERE integration_id = :integration_id
                """
            ),
            {
                "config": json.dumps(updated_cfg),
                "now": datetime.now(timezone.utc),
                "integration_id": current["integration_id"],
            },
        )

    record_audit_log(
        session,
        action="ai_ollama_test",
        resource_type="tenant_integration",
        resource_id=row["integration_id"],
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"model": model, "result": result_code},
    )
    session.commit()
    return {"result": result_code, "model": model, "reason": reason, "checked_at": checked_at}
