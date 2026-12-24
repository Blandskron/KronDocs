import json
from http.server import BaseHTTPRequestHandler, HTTPServer
import threading

import pytest
from fastapi import HTTPException

from app.config import kroniam
from app.config.settings import Settings


@pytest.fixture
def server():
    state = {"responses": {}, "requests": []}

    class Handler(BaseHTTPRequestHandler):
        def _reply(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
            state["requests"].append((self.command, self.path, self.headers.get("Authorization"), body))
            status, payload, headers = state["responses"].get(self.path, (404, {}, {}))
            raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
            self.send_response(status)
            for name, value in {**headers, "Content-Length": str(len(raw))}.items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(raw)

        do_GET = do_POST = _reply

        def log_message(self, *args):
            pass

    http = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    state["url"] = f"http://127.0.0.1:{http.server_port}"
    yield state
    http.shutdown()
    http.server_close()


@pytest.fixture
def settings(server, tmp_path):
    (tmp_path / "id").write_text("client-1\n", encoding="utf-8")
    (tmp_path / "secret").write_text("synthetic-secret\n", encoding="utf-8")
    return Settings(kroniam_issuer="http://kroniam.test", kroniam_internal_url=server["url"],
                    kroniam_client_id_file=str(tmp_path / "id"), kroniam_client_secret_file=str(tmp_path / "secret"))


def test_introspection_authenticates_with_the_files_written_by_bootstrap(server, settings):
    server["responses"]["/oauth/introspect"] = (200, {"active": True}, {})
    assert kroniam.introspect("token-1", settings) == {"active": True}
    assert server["requests"] == [
        ("POST", "/oauth/introspect", "Basic Y2xpZW50LTE6c3ludGhldGljLXNlY3JldA==", "token=token-1")
    ]


@pytest.mark.parametrize("response", [
    (401, {}, {}), (500, {}, {}), (200, b"not json", {}), (200, [], {}), (200, b"1" * (1024 * 1024 + 1), {}),
    (302, {}, {"Location": "/elsewhere"}),
])
def test_unusable_answers_are_reported_as_unavailable_and_redirects_are_not_followed(server, settings, response):
    server["responses"]["/oauth/introspect"] = response
    with pytest.raises(HTTPException) as error:
        kroniam.introspect("token-1", settings)
    assert error.value.status_code == 503
    assert [request[1] for request in server["requests"]] == ["/oauth/introspect"]


def test_missing_credentials_and_unreachable_provider_are_unavailable(settings):
    with pytest.raises(HTTPException) as error:
        kroniam.introspect("t", settings.model_copy(update={"kroniam_client_secret_file": "missing"}))
    assert error.value.status_code == 503
    with pytest.raises(HTTPException) as error:
        kroniam.introspect("t", settings.model_copy(update={"kroniam_internal_url": "http://127.0.0.1:1"}))
    assert error.value.status_code == 503


def test_userinfo_only_describes_the_token_subject(server, settings):
    server["responses"]["/oauth/userinfo"] = (200, {"sub": "a", "email": " a@example.test ", "name": 7}, {})
    assert kroniam.userinfo("t", "a", settings) == {"email": "a@example.test"}
    assert kroniam.userinfo("t", "b", settings) == {}
    server["responses"]["/oauth/userinfo"] = (403, {}, {})
    assert kroniam.userinfo("t", "a", settings) == {}


def test_directory_follows_pages_inside_the_configured_origin(server, settings):
    path = "/api/v1/organizations/org%2F1/members/"
    server["responses"].update({
        "/oauth/token": (200, {"access_token": "service"}, {}),
        path: (200, {"results": [{"sub": "a", "name": "Ana", "email": "a@example.test", "status": "active"}, {"x": 1}],
                     "next": "http://attacker.test/steal?cursor=2"}, {}),
        path + "?cursor=2": (200, {"results": [{"sub": "b"}], "next": None}, {}),
    })
    members = kroniam.organization_members(settings, "org/1")
    assert [m["external_sub"] for m in members] == ["a", "b"]
    assert members[0] == {"external_sub": "a", "email": "a@example.test", "display_name": "Ana", "status": "ACTIVE"}
    assert "resource=http%3A%2F%2Fkroniam.test%2Fapi%2Fv1%2F" in server["requests"][0][3]
    server["responses"][path] = (403, {}, {})
    with pytest.raises(HTTPException) as error:
        kroniam.organization_members(settings, "org/1")
    assert error.value.status_code == 403
