"""Tenant AI integration settings & Groq provider control (KIAM-F1-T02)."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
import logging
import os
import threading
from time import time
from typing import Any
import urllib.error
import urllib.request
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext
from app.domain.audit import record_audit_log
from app.domain.secrets_cipher import SecretDecryptionError, SecretsCipher

logger = logging.getLogger("app.integrations")

GROQ_PROVIDER = "groq"
GROQ_PROBE_TIMEOUT_SECONDS = 10
GROQ_TEST_RATE_LIMIT = 5
RATE_LIMIT_WINDOW_SECONDS = 60
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
DEFAULT_GROQ_PARAMS = {
    "max_tokens": 2000,
    "temperature": 0.3,
    "timeout_seconds": 60,
}
NON_CHAT_MODEL_KEYWORDS = ("whisper", "tts", "guard", "prompt-guard", "playai", "orpheus")


class _FixedWindowRateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[tuple[str, str, int], int] = defaultdict(int)

    def consume(self, namespace: str, subject: str, limit: int, window_seconds: int = RATE_LIMIT_WINDOW_SECONDS) -> int:
        now = int(time())
        window = now // window_seconds
        key = (namespace, subject, window)
        with self._lock:
            if len(self._buckets) > 4096:
                stale = [k for k in self._buckets if k[2] < window - 1]
                for k in stale:
                    self._buckets.pop(k, None)
            if self._buckets[key] >= limit:
                return window_seconds - (now % window_seconds)
            self._buckets[key] += 1
            return 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = _FixedWindowRateLimiter()


def get_groq_api_base_url() -> str:
    return os.environ.get("GROQ_API_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")


def get_cipher() -> SecretsCipher | None:
    try:
        return SecretsCipher.from_environ(os.environ)
    except ValueError:
        return None


def resolve_target_tenant_id(session: Session, principal: PrincipalContext) -> str:
    active_tenant_id = principal.active_tenant_id
    if active_tenant_id:
        if not principal.can_manage_ai_settings(active_tenant_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No tienes permisos para administrar la configuración de IA.",
            )
        row = session.execute(
            text("SELECT tenant_id FROM public.tenants WHERE tenant_id = :tid AND status = 'ACTIVE'"),
            {"tid": active_tenant_id},
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Empresa activa no disponible.",
            )
        return str(row[0])

    if principal.is_platform_admin:
        row = session.execute(
            text("SELECT tenant_id FROM public.tenants WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1")
        ).first()
        if row is not None:
            return str(row[0])
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Crea o asigna una empresa activa antes de configurar integraciones de IA.",
        )

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="No tienes permisos para administrar la configuración de IA.",
    )


def get_integration_row(session: Session, tenant_id: str, provider: str, *, for_update: bool = False) -> dict[str, Any] | None:
    lock_clause = " FOR UPDATE" if for_update else ""
    row = session.execute(
        text(
            f"""
            SELECT integration_id, tenant_id, provider, status, config,
                   secrets_encrypted, updated_by_user_id, created_at, updated_at
            FROM public.tenant_integrations
            WHERE tenant_id = :tenant_id AND provider = :provider
            {lock_clause}
            """
        ),
        {"tenant_id": tenant_id, "provider": provider},
    ).mappings().first()
    return dict(row) if row is not None else None


def get_or_create_integration_row(
    session: Session,
    tenant_id: str,
    provider: str,
    *,
    default_status: str = "DISABLED",
    default_config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    existing = get_integration_row(session, tenant_id, provider, for_update=True)
    if existing is not None:
        return existing

    integration_id = str(uuid4())
    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            INSERT INTO public.tenant_integrations (
                integration_id, tenant_id, provider, status, config, created_at, updated_at
            )
            VALUES (
                :integration_id, :tenant_id, :provider, :status, CAST(:config AS jsonb), :now, :now
            )
            ON CONFLICT (tenant_id, provider) DO NOTHING
            """
        ),
        {
            "integration_id": integration_id,
            "tenant_id": tenant_id,
            "provider": provider,
            "status": default_status,
            "config": json.dumps(default_config or {}),
            "now": now,
        },
    )
    row = get_integration_row(session, tenant_id, provider, for_update=True)
    assert row is not None
    return row


def _extract_encrypted_api_key(integration: dict[str, Any] | None) -> str | None:
    if not integration or not integration.get("secrets_encrypted"):
        return None
    raw = str(integration["secrets_encrypted"])
    if raw.startswith("secrets1."):
        return raw
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict) and isinstance(parsed.get("api_key"), str):
            return parsed["api_key"]
    except ValueError:
        return None
    return None


def _decrypt_api_key(
    integration: dict[str, Any] | None, cipher: SecretsCipher | None
) -> tuple[str | None, str | None]:
    encrypted = _extract_encrypted_api_key(integration)
    if not encrypted:
        return None, "not_configured"
    if cipher is None:
        return None, "encryption_unavailable"
    try:
        return cipher.decrypt(encrypted), None
    except SecretDecryptionError:
        return None, "decryption_error"


def _effective_status(integration: dict[str, Any] | None, has_secret: bool, decrypt_error: str | None) -> str:
    if not integration or not has_secret:
        return "not_configured"
    if decrypt_error:
        return "error"
    last_check = (integration.get("config") or {}).get("last_check") or {}
    result = last_check.get("result")
    if result == "ok":
        return "connected"
    if result in {"auth", "model", "rate_limited", "network", "timeout", "provider_error"}:
        return "error"
    return "ready_to_test"


def serialize_groq_settings(integration: dict[str, Any] | None, cipher: SecretsCipher | None) -> dict[str, Any]:
    config = dict((integration.get("config") if integration else None) or {})
    encrypted = _extract_encrypted_api_key(integration)
    has_secret = bool(encrypted)
    plaintext, decrypt_error = _decrypt_api_key(integration, cipher) if has_secret else (None, None)

    fingerprint = config.get("key_fingerprint")
    if plaintext and not fingerprint:
        fingerprint = SecretsCipher.fingerprint(plaintext)

    last_check = config.get("last_check")
    if decrypt_error and not last_check:
        last_check = {"at": None, "result": decrypt_error}

    updated_at = integration.get("updated_at") if integration else None
    updated_iso = updated_at.isoformat() if isinstance(updated_at, datetime) else (str(updated_at) if updated_at else None)

    return {
        "provider": GROQ_PROVIDER,
        "configured": has_secret and decrypt_error is None,
        "status": _effective_status(integration, has_secret, decrypt_error),
        "model": config.get("model") or DEFAULT_GROQ_MODEL,
        "params": {
            "max_tokens": int(config.get("max_tokens", DEFAULT_GROQ_PARAMS["max_tokens"])),
            "temperature": float(config.get("temperature", DEFAULT_GROQ_PARAMS["temperature"])),
            "timeout_seconds": int(config.get("timeout_seconds", DEFAULT_GROQ_PARAMS["timeout_seconds"])),
        },
        "last_check": last_check,
        "key_fingerprint": fingerprint if has_secret else None,
        "encryption_ready": cipher is not None,
        "updated_at": updated_iso,
    }


def _groq_http_request(method: str, path: str, api_key: str, payload: dict[str, Any] | None = None) -> tuple[int, dict]:
    url = f"{get_groq_api_base_url()}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=GROQ_PROBE_TIMEOUT_SECONDS) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body) if body else {}
        except ValueError:
            parsed = {}
        return exc.code, parsed
    except TimeoutError:
        return 504, {"error": {"message": "Timeout contacting Groq."}}
    except (OSError, json.JSONDecodeError):
        return 502, {"error": {"message": "Network error contacting Groq."}}


def _is_chat_model(model_entry: dict[str, Any]) -> bool:
    model_id = str(model_entry.get("id") or "").strip()
    if not model_id:
        return False
    lowered = model_id.lower()
    if any(keyword in lowered for keyword in NON_CHAT_MODEL_KEYWORDS):
        return False
    return model_entry.get("active", True) is not False


def fetch_groq_chat_models(api_key: str) -> tuple[str, list[str], str | None]:
    code, body = _groq_http_request("GET", "/models", api_key)
    if code == 200:
        raw_models = body.get("data") if isinstance(body, dict) else None
        if not isinstance(raw_models, list):
            return "provider_error", [], "Respuesta de modelos no válida."
        models = sorted({
            str(item["id"]).strip()
            for item in (raw_models or [])
            if isinstance(item, dict) and _is_chat_model(item)
        })
        return "ok", models, None
    if code in (401, 403):
        return "auth", [], "La clave API de Groq fue rechazada por el proveedor."
    if code == 429:
        return "rate_limited", [], "Groq reportó límite de tasa (rate limit). Intenta nuevamente en unos segundos."
    if code == 504:
        return "timeout", [], "Tiempo de espera agotado al consultar Groq."
    if code == 502:
        return "network", [], "No fue posible conectar con el servicio de Groq."
    return "provider_error", [], "Groq devolvió un error inesperado al listar modelos."


def probe_groq_completion(api_key: str, model: str) -> tuple[str, str | None]:
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "ping"}],
        "max_completion_tokens": 1,
        "temperature": 0,
    }
    code, _ = _groq_http_request("POST", "/chat/completions", api_key, payload=payload)
    if code == 200:
        return "ok", None
    if code in (401, 403):
        return "auth", "La clave API de Groq fue rechazada por el proveedor."
    if code in (400, 404):
        return "model", f"El modelo '{model}' no está disponible o no es válido en Groq."
    if code == 429:
        return "rate_limited", "Groq reportó límite de tasa (rate limit) durante la prueba."
    if code == 504:
        return "timeout", "Tiempo de espera agotado al probar el modelo en Groq."
    if code == 502:
        return "network", "No fue posible conectar con el servicio de Groq."
    return "provider_error", "Groq devolvió un error inesperado durante la prueba."


def get_groq_settings(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    integration = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    return serialize_groq_settings(integration, get_cipher())


def patch_groq_settings(
    session: Session,
    principal: PrincipalContext,
    *,
    model: str | None = None,
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    integration = get_or_create_integration_row(
        session, tenant_id, GROQ_PROVIDER, default_status="DISABLED", default_config={}
    )
    config = dict(integration.get("config") or {})
    if model is not None:
        config["model"] = model.strip()
    if params is not None:
        for key in ("max_tokens", "temperature", "timeout_seconds"):
            if key in params and params[key] is not None:
                config[key] = params[key]

    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            UPDATE public.tenant_integrations
            SET config = CAST(:config AS jsonb),
                updated_by_user_id = :actor,
                updated_at = :now
            WHERE integration_id = :integration_id
            """
        ),
        {
            "config": json.dumps(config),
            "actor": principal.principal_id,
            "now": now,
            "integration_id": integration["integration_id"],
        },
    )
    record_audit_log(
        session,
        action="ai_settings_write",
        resource_type="tenant_integration",
        resource_id=integration["integration_id"],
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"provider": GROQ_PROVIDER, "sub_action": "patch_config", "model": config.get("model")},
    )
    session.commit()
    updated = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    return serialize_groq_settings(updated, get_cipher())


def put_groq_credentials(session: Session, principal: PrincipalContext, api_key: str) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    cipher = get_cipher()
    if cipher is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "detail": "El cifrado de secretos (SECRETS_ENCRYPTION_KEY) no está configurado en el servidor.",
                "code": "ENCRYPTION_NOT_CONFIGURED",
            },
        )

    encrypted = cipher.encrypt(api_key)
    fingerprint = SecretsCipher.fingerprint(api_key)
    integration = get_or_create_integration_row(
        session, tenant_id, GROQ_PROVIDER, default_status="ENABLED", default_config={}
    )
    config = dict(integration.get("config") or {})
    config["key_fingerprint"] = fingerprint
    config.pop("last_check", None)

    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            UPDATE public.tenant_integrations
            SET config = CAST(:config AS jsonb),
                secrets_encrypted = :secrets_encrypted,
                status = 'ENABLED',
                updated_by_user_id = :actor,
                updated_at = :now
            WHERE integration_id = :integration_id
            """
        ),
        {
            "config": json.dumps(config),
            "secrets_encrypted": encrypted,
            "actor": principal.principal_id,
            "now": now,
            "integration_id": integration["integration_id"],
        },
    )
    record_audit_log(
        session,
        action="ai_settings_write",
        resource_type="tenant_integration",
        resource_id=integration["integration_id"],
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"provider": GROQ_PROVIDER, "sub_action": "put_credentials", "key_fingerprint": fingerprint},
    )
    session.commit()
    updated = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    return serialize_groq_settings(updated, cipher)


def delete_groq_credentials(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    integration = get_integration_row(session, tenant_id, GROQ_PROVIDER, for_update=True)
    if integration is not None:
        config = dict(integration.get("config") or {})
        config.pop("key_fingerprint", None)
        config.pop("last_check", None)
        now = datetime.now(timezone.utc)
        session.execute(
            text(
                """
                UPDATE public.tenant_integrations
                SET config = CAST(:config AS jsonb),
                    secrets_encrypted = NULL,
                    status = 'DISABLED',
                    updated_by_user_id = :actor,
                    updated_at = :now
                WHERE integration_id = :integration_id
                """
            ),
            {
                "config": json.dumps(config),
                "actor": principal.principal_id,
                "now": now,
                "integration_id": integration["integration_id"],
            },
        )
    record_audit_log(
        session,
        action="ai_settings_write",
        resource_type="tenant_integration",
        resource_id=integration["integration_id"] if integration else None,
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"provider": GROQ_PROVIDER, "sub_action": "delete_credentials"},
    )
    session.commit()
    updated = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    return serialize_groq_settings(updated, get_cipher())


def list_groq_models(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    integration = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    api_key, err = _decrypt_api_key(integration, get_cipher())
    if err or not api_key:
        return {
            "result": err or "not_configured",
            "models": [],
            "reason": "No hay una clave Groq activa disponible.",
        }
    result_code, models, reason = fetch_groq_chat_models(api_key)
    return {"result": result_code, "models": models, "reason": reason}


def test_groq_connection(
    session: Session, principal: PrincipalContext, model_override: str | None = None
) -> dict[str, Any]:
    tenant_id = resolve_target_tenant_id(session, principal)
    retry_after = rate_limiter.consume("ai-groq-test", principal.principal_id, GROQ_TEST_RATE_LIMIT)
    if retry_after > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas pruebas de conexión. Espera un minuto.",
            headers={"Retry-After": str(retry_after)},
        )

    integration = get_integration_row(session, tenant_id, GROQ_PROVIDER)
    api_key, err = _decrypt_api_key(integration, get_cipher())
    checked_at = datetime.now(timezone.utc).isoformat()
    model = (
        (model_override or "").strip()
        or ((integration.get("config") or {}).get("model") if integration else None)
        or DEFAULT_GROQ_MODEL
    )

    if err or not api_key:
        return {
            "result": err or "not_configured",
            "model": model,
            "models": [],
            "reason": "Configura y guarda una clave API de Groq antes de probar la conexión.",
            "checked_at": checked_at,
        }

    models_result, models, models_reason = fetch_groq_chat_models(api_key)
    if models_result != "ok":
        final_result, final_reason = models_result, models_reason
    else:
        final_result, final_reason = probe_groq_completion(api_key, model)

    if integration is not None:
        config = dict(integration.get("config") or {})
        config["last_check"] = {"at": checked_at, "result": final_result, "reason": final_reason}
        session.execute(
            text(
                """
                UPDATE public.tenant_integrations
                SET config = CAST(:config AS jsonb),
                    updated_by_user_id = :actor,
                    updated_at = :now
                WHERE integration_id = :integration_id
                  AND updated_at = :expected_updated_at
                """
            ),
            {
                "config": json.dumps(config),
                "actor": principal.principal_id,
                "now": datetime.now(timezone.utc),
                "integration_id": integration["integration_id"],
                "expected_updated_at": integration["updated_at"],
            },
        )

    record_audit_log(
        session,
        action="ai_settings_test",
        resource_type="tenant_integration",
        resource_id=integration["integration_id"] if integration else None,
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"provider": GROQ_PROVIDER, "model": model, "result": final_result},
    )
    session.commit()
    return {
        "result": final_result,
        "model": model,
        "models": models,
        "reason": final_reason,
        "checked_at": checked_at,
    }
