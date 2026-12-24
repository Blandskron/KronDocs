import io
import json
from unittest.mock import Mock
from urllib.error import HTTPError, URLError

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.config import identity
from app.config.identity import load_identity as actual_loader


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(identity, "load_identity", actual_loader)
    monkeypatch.setenv("AUTH_IDENTITY_URL", "http://workspace.test/api/workspace/me/")


def profile(**changes):
    return {"id": "synthetic-principal", "is_superuser": False, "is_superadmin": False, "is_staff": False,
            "groups": [], "permissions": [], "roles": [], "active_permissions": ["view_documents"],
            "tenant_memberships": [{"tenant_id": "tenant", "role": "USER"}],
            "active_tenant_id": "tenant", "active_area_id": None, "active_role": "USER", **changes}


def transport(monkeypatch, body=b"", error=None):
    opener = Mock()
    opener.open.side_effect = error
    opener.open.return_value = io.BytesIO(body)
    monkeypatch.setattr(identity, "build_opener", lambda *args: opener)
    return opener


def authenticate(token="synthetic-token"):
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token) if token else None
    return identity.require_authenticated_user(credentials)


def test_every_request_uses_the_current_profile(monkeypatch):
    opener = transport(monkeypatch, json.dumps(profile()).encode())
    assert authenticate() == {**profile(), "user_id": "synthetic-principal"}
    request = opener.open.call_args.args[0]
    assert request.full_url == "http://workspace.test/api/workspace/me/"
    assert request.get_header("Authorization") == "Bearer synthetic-token"
    assert opener.open.call_args.kwargs["timeout"] == 5


@pytest.mark.parametrize("token", [None, "", "with space", "line\nbreak", "\u00f1"])
def test_missing_or_unprintable_token_never_reaches_the_network(monkeypatch, token):
    opener = transport(monkeypatch)
    with pytest.raises(HTTPException) as error:
        authenticate(token)
    assert error.value.status_code == 401
    assert error.value.headers == {"WWW-Authenticate": "Bearer"}
    opener.open.assert_not_called()


@pytest.mark.parametrize(("status", "expected"), [(401, 401), (403, 403), (302, 503), (429, 503), (500, 503)])
def test_provider_answers_fail_closed_without_leaking_details(monkeypatch, status, expected):
    transport(monkeypatch, error=HTTPError("http://workspace.test", status, "private-error", {}, None))
    with pytest.raises(HTTPException) as error:
        authenticate()
    assert error.value.status_code == expected
    assert "private-error" not in error.value.detail


@pytest.mark.parametrize("body", [
    b"not json", b"[]", b"x" * (identity.MAX_RESPONSE_BYTES + 1),
    *(json.dumps(profile(**changes)).encode() for changes in (
        {"id": 42}, {"id": ""}, {"id": " padded "}, {"id": "x" * 129}, {"is_superuser": "false"},
        {"groups": "admin"}, {"active_permissions": [1]}, {"active_tenant_id": 7},
        {"tenant_memberships": ["tenant"]}, {"tenant_memberships": [{"tenant_id": "tenant"}]},
    )),
])
def test_malformed_profile_never_authorizes(monkeypatch, body):
    transport(monkeypatch, body)
    with pytest.raises(HTTPException) as error:
        authenticate()
    assert error.value.status_code == 503


def test_outage_is_private_and_redirects_never_forward_the_token(monkeypatch):
    transport(monkeypatch, error=URLError("private-timeout"))
    with pytest.raises(HTTPException) as error:
        authenticate()
    assert error.value.status_code == 503
    assert "private-timeout" not in error.value.detail
    assert identity._NoRedirect().redirect_request(None, None, 302, "", {}, "http://other.test") is None
