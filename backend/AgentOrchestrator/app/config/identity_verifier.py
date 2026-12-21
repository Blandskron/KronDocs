"""Live Auth /api/users/me/ identity verification with short TTL cache (AG-017)."""

from __future__ import annotations

from threading import Lock
import hashlib
import json
from time import monotonic
from typing import Any
import urllib.error
import urllib.request

from app.application.tools.registry import redact_secrets


class IdentityUnauthorizedError(PermissionError):
    """Raised when Auth rejects a revoked, expired or disabled account (HTTP 401/403)."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code


class IdentityServiceUnavailableError(RuntimeError):
    """Raised when AUTH_IDENTITY_URL is configured but Auth cannot be reached (HTTP 503)."""


class LiveIdentityVerifier:
    """Verifies active account status and current tenant against Auth /api/users/me/."""

    def __init__(self, *, ttl_seconds: float = 10.0, transport: Any | None = None) -> None:
        self._ttl_seconds = max(0.0, ttl_seconds)
        self._transport = transport
        self._lock = Lock()
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()

    def verify(self, *, raw_token: str, auth_identity_url: str) -> dict[str, Any]:
        url = (auth_identity_url or "").strip()
        if not url:
            return {}
        token_hash = hashlib.sha256((url + "\0" + raw_token).encode("utf-8")).hexdigest()
        now = monotonic()
        with self._lock:
            cached = self._cache.get(token_hash)
        if cached is not None and cached[0] > now:
            return dict(cached[1])

        headers = {
            "Authorization": f"Bearer {raw_token}",
            "Accept": "application/json",
        }
        try:
            if self._transport is not None:
                status_code, body = self._transport(url, headers, 5.0)
            else:
                req = urllib.request.Request(url, headers=headers, method="GET")
                with urllib.request.urlopen(req, timeout=5.0) as resp:
                    status_code = int(resp.status)
                    body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise IdentityUnauthorizedError(
                    exc.code,
                    "La sesión fue revocada o la cuenta está deshabilitada en Auth.",
                ) from None
            raise IdentityServiceUnavailableError(
                redact_secrets(f"Auth devolvió HTTP {exc.code}.")
            ) from None
        except Exception:
            raise IdentityServiceUnavailableError(
                "No se pudo verificar la identidad vigente en Auth."
            ) from None

        if status_code in (401, 403):
            raise IdentityUnauthorizedError(
                status_code,
                "La sesión fue revocada o la cuenta está deshabilitada en Auth.",
            )
        if status_code != 200 or not isinstance(body, dict):
            raise IdentityServiceUnavailableError("Auth no está disponible para verificar la identidad.")
        if body.get("is_active", True) is not True:
            raise IdentityUnauthorizedError(403, "Cuenta deshabilitada.")

        for value in (body.get("id", body.get("user_id")), body.get("active_tenant_id", body.get("tenant_id"))):
            if isinstance(value, bool) or not isinstance(value, (int, str)) or not str(value).strip():
                raise IdentityUnauthorizedError(403, "Identidad o empresa activa incompleta.")
        resolved = {
            "user_id": str(body.get("id") or body.get("user_id") or ""),
            "active_tenant_id": str(body.get("active_tenant_id") or body.get("tenant_id") or ""),
            "is_superuser": body.get("is_superuser") is True or body.get("is_superadmin") is True,
            "permissions": list(body.get("permissions") or []),
        }
        if self._ttl_seconds > 0:
            with self._lock:
                if len(self._cache) >= 1024:
                    self._cache.pop(next(iter(self._cache)))
                self._cache[token_hash] = (now + self._ttl_seconds, resolved)
        return resolved


_default_verifier = LiveIdentityVerifier()


def get_default_identity_verifier() -> LiveIdentityVerifier:
    return _default_verifier
