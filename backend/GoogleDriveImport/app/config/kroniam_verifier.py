"""RFC 7662 token introspection helper for AUTH_PROVIDER=kroniam (KIAM-F2-T03)."""

from __future__ import annotations

import base64
from collections import OrderedDict
import hashlib
import json
from pathlib import Path
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from fastapi import HTTPException, status


class _IntrospectCache:
    def __init__(self, ttl_seconds: int = 30, max_entries: int = 1024) -> None:
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, dict]] = OrderedDict()

    @staticmethod
    def _key(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def get(self, token: str) -> dict | None:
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

    def put(self, token: str, payload: dict) -> None:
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


def _read_secret(settings) -> str:
    if settings.kroniam_client_secret.strip():
        return settings.kroniam_client_secret.strip()
    path_str = settings.kroniam_client_secret_file.strip()
    if path_str:
        path = Path(path_str)
        try:
            if path.is_file():
                return path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""
    return ""


def _aud_matches(aud: object, expected: str) -> bool:
    if not expected:
        return True
    if isinstance(aud, str):
        return aud == expected
    if isinstance(aud, list):
        return expected in aud
    return False


def introspect_kroniam_token(token: str, settings) -> dict:
    cached = _cache.get(token)
    if cached is not None:
        return cached

    url = settings.resolved_kroniam_introspect_url()
    client_id = settings.kroniam_client_id.strip()
    client_secret = _read_secret(settings)
    if not url or not client_id or not client_secret:
        raise HTTPException(status_code=503, detail="KronIAM verification is not configured.")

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
        with urllib.request.urlopen(req, timeout=settings.kroniam_http_timeout_seconds) as resp:
            if resp.status != 200:
                raise HTTPException(status_code=503, detail="Identity introspection failed.")
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.HTTPError, OSError, json.JSONDecodeError):
        raise HTTPException(status_code=503, detail="Identity provider unavailable.") from None

    if not isinstance(payload, dict) or not payload.get("active"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    expected_iss = settings.kroniam_issuer.strip().rstrip("/")
    token_iss = str(payload.get("iss") or "").strip().rstrip("/")
    if expected_iss and token_iss != expected_iss:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token issuer mismatch.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not _aud_matches(payload.get("aud"), settings.kroniam_audience.strip()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token audience mismatch.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not str(payload.get("sub") or "").strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    _cache.put(token, payload)
    return payload
