"""Who is calling, as resolved by WorkspaceControl from the KronIAM token.

This file is identical in every KronDocs service (scripts/ci/check_identity_client.py). Services never
validate tokens or hold KronIAM credentials: each request asks for the current profile, so suspended
people and changed permissions apply at once.
"""

from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

DEFAULT_IDENTITY_URL = "http://127.0.0.1:8020/api/workspace/me/"
MAX_RESPONSE_BYTES = 1024 * 1024
TIMEOUT_SECONDS = 5

bearer_scheme = HTTPBearer(auto_error=False)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401, detail="Invalid authentication token.", headers={"WWW-Authenticate": "Bearer"}
    )


def _is_text(value: object) -> bool:
    return isinstance(value, str) and 0 < len(value) <= 128 and value == value.strip() and value.isprintable()


def _valid(profile: object) -> bool:
    if not isinstance(profile, dict) or not _is_text(profile.get("id")):
        return False
    memberships = profile.get("tenant_memberships")
    return (
        all(isinstance(profile.get(name), bool) for name in ("is_superuser", "is_superadmin", "is_staff"))
        and all(
            isinstance(profile.get(name), list) and all(isinstance(item, str) for item in profile[name])
            for name in ("groups", "permissions", "roles", "active_permissions")
        )
        and all(
            name in profile and (profile[name] is None or _is_text(profile[name]))
            for name in ("active_tenant_id", "active_area_id", "active_role")
        )
        and isinstance(memberships, list)
        and all(
            isinstance(item, dict) and _is_text(item.get("tenant_id")) and _is_text(item.get("role"))
            for item in memberships
        )
    )


def load_identity(token: str) -> dict[str, Any]:
    url = os.environ.get("AUTH_IDENTITY_URL", "").strip() or DEFAULT_IDENTITY_URL
    unavailable = HTTPException(status_code=503, detail="Identity verification is unavailable.")
    try:
        request = Request(url, headers={"Authorization": "Bearer " + token, "Accept": "application/json"})
        # Never forward the credential through an environment proxy or a redirect.
        with build_opener(ProxyHandler({}), _NoRedirect()).open(request, timeout=TIMEOUT_SECONDS) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
        profile = json.loads(raw) if len(raw) <= MAX_RESPONSE_BYTES else None
    except HTTPError as exc:
        if exc.code == 401:
            raise _unauthorized() from None
        if exc.code == 403:
            raise HTTPException(status_code=403, detail="Access to this workspace is not active.") from None
        raise unavailable from None
    except (OSError, ValueError):
        raise unavailable from None
    if not _valid(profile):
        raise unavailable
    return {**profile, "user_id": profile["id"]}


def require_authenticated_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if credentials is None:
        raise HTTPException(
            status_code=401, detail="Authentication token required.", headers={"WWW-Authenticate": "Bearer"}
        )
    # Visible ASCII only: anything else cannot be a token and must not reach an HTTP header.
    if not all("!" <= character <= "~" for character in credentials.credentials):
        raise _unauthorized()
    return load_identity(credentials.credentials)
