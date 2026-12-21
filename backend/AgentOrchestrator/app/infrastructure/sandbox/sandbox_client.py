"""Internal HTTP RPC client for hardened code-sandbox-runner sidecar (AG-010 / AG-011)."""

from __future__ import annotations

import json
from http.client import HTTPException
import os
import re
import urllib.error
import urllib.request
from typing import Any

from app.application.tools.registry import redact_secrets

MAX_CODE_BYTES = 8192
FORBIDDEN_CODE_PATTERNS = (
    re.compile(r"\bDeno\.(env|readFile|writeFile|run|Command|open|listen|connect)\b"),
    re.compile(r"\b(fetch|WebSocket|XMLHttpRequest)\s*\("),
    re.compile(r"\bimport\s+.*from\s+['\"]https?://"),
    re.compile(r"\bprocess\.env\b"),
    re.compile(r"\brequire\s*\(\s*['\"](fs|child_process|net|http|https|vm)['\"]\s*\)"),
)


ERROR_MESSAGES = {
    "BUSY": "El sandbox está ocupado. Reintenta en unos segundos.",
    "TIMEOUT": "Se agotó el tiempo de Code Mode. Reduce los documentos seleccionados.",
    "OUTPUT_LIMIT": "El resultado supera 64 KiB. Solicita un resumen más breve.",
    "INPUT_LIMIT": "La evidencia supera 256 KiB. Selecciona menos documentos.",
    "SCRIPT_FAILED": "No se pudo ejecutar la transformación generada.",
    "INVALID_RESULT": "La transformación no devolvió un resultado JSON válido.",
    "POLICY": "La transformación solicitó una operación no permitida.",
    "UNAVAILABLE": "El sandbox no está disponible. Reintenta más tarde.",
}


class SandboxError(RuntimeError):
    def __init__(self, reason: str) -> None:
        reason = reason if reason in ERROR_MESSAGES else "UNAVAILABLE"
        self.code = f"SANDBOX_{reason}"
        super().__init__(ERROR_MESSAGES[reason])


class CodeSandboxValidationError(ValueError):
    """Raised when generated code violates size or static safety policies before hitting the sandbox."""


def validate_sandbox_script(code: str) -> str:
    cleaned = (code or "").strip()
    if not cleaned:
        raise CodeSandboxValidationError("El script de Code Mode está vacío.")
    if len(cleaned.encode("utf-8")) > MAX_CODE_BYTES:
        raise CodeSandboxValidationError(f"El script excede el límite máximo de {MAX_CODE_BYTES} bytes.")
    for pattern in FORBIDDEN_CODE_PATTERNS:
        if pattern.search(cleaned):
            raise CodeSandboxValidationError("El script intenta invocar APIs bloqueadas por la política del sandbox.")
    if redact_secrets(cleaned) != cleaned:
        raise CodeSandboxValidationError("El script contiene credenciales.")
    return cleaned


def strip_credentials_from_data(data: Any) -> Any:
    """Guarantees no JWT, API key, secret envelope or DATABASE_URL ever enters the sandbox."""
    if isinstance(data, str):
        return redact_secrets(data)
    if isinstance(data, list):
        return [strip_credentials_from_data(item) for item in data]
    if isinstance(data, dict):
        safe: dict[str, Any] = {}
        for key, value in data.items():
            lowered = str(key).lower()
            if any(
                forbidden in lowered
                for forbidden in ("token", "jwt", "api_key", "secret", "password", "authorization", "database_url")
            ):
                continue
            safe[str(key)] = strip_credentials_from_data(value)
        return safe
    return data


class SandboxHttpClient:
    """Calls code-sandbox-runner POST /execute over internal Docker network with zero credentials."""

    def __init__(
        self,
        sandbox_url: str = "http://code-sandbox-runner:8090",
        *,
        timeout_ms: int = 5000,
        transport: Any | None = None,
    ) -> None:
        self._sandbox_url = sandbox_url.rstrip("/")
        self._timeout_ms = max(500, min(int(timeout_ms), 10000))
        self._transport = transport

    def execute(self, *, code: str, data: dict[str, Any]) -> dict[str, Any]:
        validated_code = validate_sandbox_script(code)
        sanitized_data = strip_credentials_from_data(data)
        payload = {
            "code": validated_code,
            "data": sanitized_data,
            "timeout_ms": self._timeout_ms,
        }
        try:
            body = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
        except (UnicodeError, ValueError, TypeError):
            raise CodeSandboxValidationError("Datos de Code Mode inválidos.") from None
        if len(body) > 262144:
            raise SandboxError("INPUT_LIMIT")
        url = f"{self._sandbox_url}/execute"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        internal_token = (os.environ.get("SANDBOX_INTERNAL_TOKEN") or "").strip()
        if internal_token:
            headers["X-Sandbox-Token"] = internal_token
        timeout_sec = (self._timeout_ms / 1000.0) + 2.0

        try:
            if self._transport is not None:
                result = self._transport(url, payload, headers, timeout_sec)
            else:
                req = urllib.request.Request(url, data=body, headers=headers, method="POST")
                # Internal RPC must never follow redirects or inherit an HTTP proxy.
                client = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())
                try:
                    with client.open(req, timeout=timeout_sec) as resp:
                        raw = resp.read(524289)
                        if len(raw) > 524288:
                            raise SandboxError("INVALID_RESULT")
                        result = json.loads(raw.decode("utf-8"))
                except urllib.error.HTTPError as error:
                    with error:
                        if error.code not in (400, 403, 408, 413, 422, 429):
                            raise SandboxError("UNAVAILABLE") from None
                        detail = json.loads(error.read(4096).decode("utf-8"))
                        reason = detail.get("error_code") if isinstance(detail, dict) else None
                        raise SandboxError(str(reason)) from None
            if not isinstance(result, dict) or result.get("ok") is not True:
                raise SandboxError(str(result.get("error_code")) if isinstance(result, dict) else "INVALID_RESULT")
            duration = result.get("duration_ms")
            stdout = result.get("stdout", "")
            if ("output" not in result or not isinstance(stdout, str) or isinstance(duration, bool)
                    or not isinstance(duration, int) or duration < 0):
                raise SandboxError("INVALID_RESULT")
            return {
                "ok": True,
                "output": strip_credentials_from_data(result["output"]),
                "stdout": redact_secrets(stdout)[:4000],
                "duration_ms": duration,
            }
        except TimeoutError:
            raise SandboxError("TIMEOUT") from None
        except (HTTPException, OSError, ValueError, RecursionError):
            raise SandboxError("UNAVAILABLE") from None


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None
