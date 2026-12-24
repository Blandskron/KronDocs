"""Synthetic identity for the service suites, identical in every service.

The bearer carries the profile that WorkspaceControl would answer, so tests choose who is calling
without a running KronIAM. test_current_identity.py covers the real transport.
"""

import json
from base64 import urlsafe_b64decode, urlsafe_b64encode

import pytest
from fastapi import HTTPException


def identity(user_id="42", **claims):
    memberships = claims.get("tenant_memberships", [])
    return {
        "id": str(user_id), "user_id": str(user_id), "email": "", "display_name": "",
        "is_superuser": False, "is_superadmin": False, "is_staff": False,
        "groups": [], "permissions": [], "roles": [], "active_permissions": [],
        "tenant_memberships": memberships,
        "active_tenant_id": memberships[0]["tenant_id"] if memberships else None,
        "active_area_id": None, "active_role": None, **claims,
    }


def bearer(user_id="42", **claims):
    profile = json.dumps(identity(user_id, **claims)).encode()
    return {"Authorization": "Bearer " + urlsafe_b64encode(profile).decode()}


def _load(token):
    try:
        return json.loads(urlsafe_b64decode(token))
    except ValueError:
        raise HTTPException(401, "Invalid authentication token.", {"WWW-Authenticate": "Bearer"}) from None


@pytest.fixture(autouse=True)
def synthetic_identity(monkeypatch):
    monkeypatch.setattr("app.config.identity.load_identity", _load)
