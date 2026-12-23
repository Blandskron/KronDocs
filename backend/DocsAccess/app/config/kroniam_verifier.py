"""RFC 7662 token introspection verifier for AUTH_PROVIDER=kroniam (KIAM-F2-T04 / KIAM-F3-T01)."""

from __future__ import annotations

import base64
from collections import OrderedDict
import hashlib
import json
import os
from pathlib import Path
import threading
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request

from fastapi import HTTPException, status


class _IntrospectCache:
    def __init__(self, ttl_seconds: int = 30, max_entries: int = 1024) -> None:
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()

    @staticmethod
    def _key(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def get(self, token: str) -> dict[str, Any] | None:
        key = self._key(token)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, payload = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return dict(payload)

    def put(self, token: str, payload: dict[str, Any]) -> None:
        key = self._key(token)
        ttl = float(self._ttl)
        exp = payload.get("exp")
        if isinstance(exp, (int, float)):
            remaining = float(exp) - time.time()
            if remaining <= 0:
                return
            ttl = min(ttl, remaining)
        with self._lock:
            self._store[key] = (time.monotonic() + ttl, dict(payload))
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)


_cache = _IntrospectCache()


def is_kroniam_provider() -> bool:
    return os.environ.get("AUTH_PROVIDER", "legacy").strip().lower() == "kroniam"


def _read_secret() -> str:
    direct = os.environ.get("KRONIAM_CLIENT_SECRET", "").strip()
    if direct:
        return direct
    path_str = os.environ.get("KRONIAM_CLIENT_SECRET_FILE", "").strip()
    if path_str:
        path = Path(path_str)
        try:
            if path.is_file():
                return path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""
    return ""


def _resolve_introspect_url() -> str:
    explicit = os.environ.get("KRONIAM_INTROSPECT_URL", "").strip()
    if explicit:
        return explicit
    base = (
        os.environ.get("KRONIAM_INTERNAL_URL", "").strip()
        or os.environ.get("KRONIAM_ISSUER", "").strip()
    ).rstrip("/")
    return f"{base}/oauth/introspect" if base else ""


def _aud_matches(aud: object, expected: str) -> bool:
    if not expected:
        return True
    if isinstance(aud, str):
        return aud == expected
    if isinstance(aud, list):
        return expected in aud
    return False


def verify_kroniam_bearer(token: str) -> dict[str, Any]:
    issuer = os.environ.get("KRONIAM_ISSUER", "").strip()
    audience = os.environ.get("KRONIAM_AUDIENCE", "").strip()
    if not issuer or not audience:
        raise HTTPException(status_code=503, detail="Missing KronIAM issuer or audience.")
    cache_key = json.dumps([issuer, audience, token])
    cached = _cache.get(cache_key)
    if cached is not None:
        return cached

    url = _resolve_introspect_url()
    client_id = os.environ.get("KRONIAM_CLIENT_ID", "").strip()
    client_secret = _read_secret()
    if not url or not client_id or not client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="KronIAM verification is not configured.",
        )

    timeout = max(1, min(30, int(os.environ.get("KRONIAM_HTTP_TIMEOUT_SECONDS", "5"))))
    basic = base64.b64encode(f"{client_id}:{client_secret}".encode("utf-8")).decode("ascii")
    body = urllib.parse.urlencode({"token": token}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Basic {basic}",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                raise HTTPException(status_code=503, detail="Identity introspection failed.")
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.HTTPError, OSError, json.JSONDecodeError):
        raise HTTPException(status_code=503, detail="Identity provider unavailable.") from None

    if not isinstance(payload, dict) or payload.get("active") is not True:
        raise HTTPException(status_code=401, detail="Inactive token.")
    if (
        payload.get("iss") != issuer
        or not _aud_matches(payload.get("aud"), audience)
        or any(not isinstance(payload.get(k), str) or not payload[k].strip()
               for k in ("sub", "organization"))
        or not isinstance(payload.get("exp"), (int, float))
        or not payload["exp"] > time.time()
    ):
        raise HTTPException(status_code=401, detail="Invalid token claims.")

    # External roles never populate legacy groups or platform privileges.
    sub = payload["sub"]
    active_tenant = payload["organization"]
    normalized: dict[str, Any] = {
        "user_id": sub,
        "iss": issuer,
        "organization": active_tenant,
        "exp": payload["exp"],
        "sub": sub,
        "email": str(payload.get("email") or ""),
        "username": str(payload.get("preferred_username") or payload.get("email") or sub),
        "is_superuser": False,
        "is_superadmin": False,
        "roles": [],
        "groups": [],
        "grupos": [],
        "permissions": [],
        "permisos": [],
        "active_tenant_id": active_tenant,
        "tenant_memberships": [],
        "auth_provider": "kroniam",
    }
    _cache.put(cache_key, normalized)
    return normalized
