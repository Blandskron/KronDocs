"""Server-side KronIAM client: introspection, userinfo and member directory.

Never follows redirects or environment proxies, so credentials only reach the configured origin.
"""

from __future__ import annotations

import base64
import json
import logging
from pathlib import Path
from typing import Any
import urllib.error
import urllib.parse
import urllib.request

from fastapi import HTTPException

from app.config.settings import Settings

logger = logging.getLogger("app.kroniam")
MAX_RESPONSE_BYTES = 1024 * 1024
MAX_DIRECTORY_PAGES = 50


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def unavailable(detail: str = "Identity provider unavailable.") -> HTTPException:
    return HTTPException(status_code=503, detail=detail)


def _read_file(path: str) -> str:
    try:
        return Path(path).read_text(encoding="utf-8").strip() if path.strip() else ""
    except OSError:
        return ""


def client_credentials(settings: Settings) -> tuple[str, str]:
    client_id = settings.kroniam_client_id.strip() or _read_file(settings.kroniam_client_id_file)
    secret = settings.kroniam_client_secret.strip() or _read_file(settings.kroniam_client_secret_file)
    if not client_id or not secret:
        logger.error("KronIAM client credentials are not configured.")
        raise unavailable("KronIAM verification is not configured.")
    return client_id, secret


def base_url(settings: Settings) -> str:
    base = (settings.kroniam_internal_url or settings.kroniam_issuer).strip().rstrip("/")
    if not base:
        raise unavailable("KronIAM verification is not configured.")
    return base


def request_json(
    settings: Settings, url: str, *, authorization: str | None = None, form: dict[str, str] | None = None
) -> Any:
    """Returns the decoded body. HTTPError is left to the caller; network and format errors become 503."""
    headers = {"Accept": "application/json"}
    if authorization:
        headers["Authorization"] = authorization
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode("utf-8")
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    request = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())
    try:
        with opener.open(request, timeout=settings.auth_http_timeout_seconds) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
        if len(raw) > MAX_RESPONSE_BYTES:
            raise ValueError("response too large")
        return json.loads(raw)
    except urllib.error.HTTPError:
        raise
    except (OSError, ValueError) as exc:
        logger.warning("KronIAM request failed: %s", type(exc).__name__)
        raise unavailable() from None


def introspect(token: str, settings: Settings) -> dict:
    client_id, secret = client_credentials(settings)
    basic = base64.b64encode(f"{client_id}:{secret}".encode("utf-8")).decode("ascii")
    try:
        payload = request_json(
            settings, f"{base_url(settings)}/oauth/introspect", authorization=f"Basic {basic}", form={"token": token}
        )
    except urllib.error.HTTPError as exc:
        logger.error("KronIAM introspection rejected (HTTP %s)", exc.code)
        raise unavailable() from None
    if not isinstance(payload, dict):
        raise unavailable()
    return payload


def userinfo(token: str, subject: str, settings: Settings) -> dict[str, str]:
    """Best effort: email and name of the token's own subject. Empty when the scopes do not allow it."""
    try:
        payload = request_json(settings, f"{base_url(settings)}/oauth/userinfo", authorization=f"Bearer {token}")
    except (urllib.error.HTTPError, HTTPException):
        return {}
    if not isinstance(payload, dict) or payload.get("sub") != subject:
        return {}
    return {
        key: payload[key].strip()[:320]
        for key in ("email", "name")
        if isinstance(payload.get(key), str) and payload[key].strip()
    }


def organization_members(settings: Settings, external_org_id: str) -> list[dict[str, str]]:
    base, issuer = base_url(settings), settings.kroniam_issuer.strip().rstrip("/")
    client_id, secret = client_credentials(settings)
    try:
        granted = request_json(settings, f"{base}/oauth/token", form={
            "grant_type": "client_credentials", "client_id": client_id, "client_secret": secret,
            "resource": f"{issuer}/api/v1/",
        })
        token = granted.get("access_token") if isinstance(granted, dict) else None
        if not isinstance(token, str) or not token:
            raise unavailable("Directorio de KronIAM no disponible.")
        path = f"/api/v1/organizations/{urllib.parse.quote(external_org_id, safe='')}/members/"
        query, members = "", []
        for _ in range(MAX_DIRECTORY_PAGES):
            payload = request_json(settings, base + path + query, authorization=f"Bearer {token}")
            items = payload.get("results") if isinstance(payload, dict) else payload
            for item in items if isinstance(items, list) else []:
                if isinstance(item, dict) and isinstance(item.get("sub"), str):
                    members.append({
                        "external_sub": item["sub"],
                        "email": str(item.get("email") or ""),
                        "display_name": str(item.get("name") or ""),
                        "status": str(item.get("status") or "").upper(),
                    })
            following = payload.get("next") if isinstance(payload, dict) else None
            if not following:
                break
            # Only the query of the next page is used: the service token never leaves the configured origin.
            query = "?" + urllib.parse.urlsplit(str(following)).query
        return members
    except urllib.error.HTTPError as exc:
        if exc.code in (400, 401, 403):
            raise HTTPException(
                status_code=403,
                detail="La aplicación no tiene permiso de directorio sobre esta organización en KronIAM.",
            ) from None
        raise unavailable("Directorio de KronIAM no disponible.") from None
