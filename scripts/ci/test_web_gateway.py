"""Prueba el gateway del mismo origen definido en frontend/nginx.conf.

Levanta nginx con la configuración real del contenedor web, cambiando solo los
nombres de los servicios de Docker por servidores de prueba locales que
devuelven en JSON lo que recibieron. No usa Docker ni servicios reales.

Uso:
    NGINX_BIN=/ruta/a/nginx python3 scripts/ci/test_web_gateway.py

Si no encuentra nginx (variable NGINX_BIN o `nginx` en el PATH) las pruebas se
marcan como omitidas.
"""

import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NGINX_CONF = ROOT / "frontend" / "nginx.conf"
NGINX_BIN = os.environ.get("NGINX_BIN") or shutil.which("nginx")
UPSTREAM_PATTERN = re.compile(r"http://([a-z-]+-service):(\d+)")

ACCESS = "header.payload.signature"
CSRF = "A" * 32


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class EchoHandler(BaseHTTPRequestHandler):
    def _echo(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode() if length else ""
        payload = json.dumps(
            {
                "service": self.server.service_name,
                "method": self.command,
                "path": self.path,
                "authorization": self.headers.get("Authorization"),
                "cookie": self.headers.get("Cookie"),
                "x_csrftoken": self.headers.get("X-CSRFToken"),
                "host": self.headers.get("Host"),
                "body": body,
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = _echo

    def log_message(self, *args):
        pass


@unittest.skipUnless(NGINX_BIN, "nginx no está disponible (define NGINX_BIN)")
class WebGatewayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workdir = Path(tempfile.mkdtemp(prefix="kd-gateway-"))
        cls.servers = []
        conf = NGINX_CONF.read_text(encoding="utf-8")
        hosts = sorted(set(UPSTREAM_PATTERN.findall(conf)))
        for host, port in hosts:
            server = ThreadingHTTPServer(("127.0.0.1", 0), EchoHandler)
            server.service_name = host
            threading.Thread(target=server.serve_forever, daemon=True).start()
            cls.servers.append(server)
            conf = conf.replace(f"http://{host}:{port}", f"http://127.0.0.1:{server.server_port}")
        conf = re.sub(r"^\s*resolver .*;$", "", conf, flags=re.MULTILINE)
        cls.port = free_port()
        conf = conf.replace("listen 8080;", f"listen 127.0.0.1:{cls.port};")
        (cls.workdir / "default.conf").write_text(conf, encoding="utf-8")
        (cls.workdir / "nginx.conf").write_text(
            f"""
daemon off;
pid {cls.workdir}/nginx.pid;
error_log {cls.workdir}/error.log warn;
events {{}}
http {{
  access_log off;
  client_body_temp_path {cls.workdir}/body;
  proxy_temp_path {cls.workdir}/proxy;
  fastcgi_temp_path {cls.workdir}/fastcgi;
  uwsgi_temp_path {cls.workdir}/uwsgi;
  scgi_temp_path {cls.workdir}/scgi;
  include {cls.workdir}/default.conf;
}}
""",
            encoding="utf-8",
        )
        cls.nginx = subprocess.Popen(
            [
                NGINX_BIN,
                "-p",
                str(cls.workdir),
                "-e",
                str(cls.workdir / "error.log"),
                "-c",
                str(cls.workdir / "nginx.conf"),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        deadline = time.time() + 10
        while time.time() < deadline:
            if cls.nginx.poll() is not None:
                output = cls.nginx.stdout.read().decode()
                raise RuntimeError(f"nginx no arrancó: {output}")
            try:
                socket.create_connection(("127.0.0.1", cls.port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        else:
            raise RuntimeError("nginx no abrió el puerto a tiempo")

    @classmethod
    def tearDownClass(cls):
        cls.nginx.terminate()
        cls.nginx.wait(timeout=10)
        for server in cls.servers:
            server.shutdown()
        shutil.rmtree(cls.workdir, ignore_errors=True)

    def request(self, method, path, headers=None, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request(method, path, body=body, headers=headers or {})
        response = conn.getresponse()
        raw = response.read()
        conn.close()
        is_json = response.getheader("Content-Type", "").startswith("application/json")
        data = json.loads(raw) if raw and is_json else None
        return response, data

    def test_cookie_is_forwarded_as_bearer_and_cookies_are_dropped(self):
        response, data = self.request(
            "GET",
            "/gateway/search/api/v1/search?q=contrato&page=2",
            {"Cookie": f"bd_access_token={ACCESS}; csrftoken={CSRF}; other=1"},
        )

        self.assertEqual(response.status, 200)
        self.assertEqual(data["service"], "document-search-service")
        self.assertEqual(data["path"], "/api/v1/search?q=contrato&page=2")
        self.assertEqual(data["authorization"], f"Bearer {ACCESS}")
        self.assertIsNone(data["cookie"])

    def test_explicit_authorization_header_is_never_replaced(self):
        response, data = self.request(
            "POST",
            "/gateway/library/api/v1/items",
            {"Authorization": "Bearer explicit-token", "Cookie": f"bd_access_token={ACCESS}"},
            body="{}",
        )

        self.assertEqual(response.status, 200)
        self.assertEqual(data["authorization"], "Bearer explicit-token")

    def test_request_without_credentials_reaches_service_without_authorization(self):
        response, data = self.request("GET", "/gateway/profile/health")

        self.assertEqual(response.status, 200)
        self.assertEqual(data["service"], "profile-service")
        self.assertIsNone(data["authorization"])

    def test_unsafe_cookie_request_without_csrf_header_is_rejected(self):
        response, data = self.request(
            "POST",
            "/gateway/conversation/api/v1/conversations",
            {"Cookie": f"bd_access_token={ACCESS}; csrftoken={CSRF}"},
            body="{}",
        )

        self.assertEqual(response.status, 403)
        self.assertIn("CSRF", data["detail"])
        self.assertEqual(response.getheader("X-Frame-Options"), "DENY")

    def test_unsafe_cookie_request_with_wrong_csrf_header_is_rejected(self):
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            response, _ = self.request(
                method,
                "/gateway/access/api/v1/permissions",
                {"Cookie": f"bd_access_token={ACCESS}; csrftoken={CSRF}", "X-CSRFToken": "B" * 32},
                body="{}",
            )
            self.assertEqual(response.status, 403, method)

    def test_unsafe_cookie_request_without_csrf_cookie_is_rejected(self):
        response, _ = self.request(
            "DELETE",
            "/gateway/library/api/v1/items/1",
            {"Cookie": f"bd_access_token={ACCESS}", "X-CSRFToken": CSRF},
        )

        self.assertEqual(response.status, 403)

    def test_unsafe_cookie_request_with_matching_csrf_is_forwarded(self):
        response, data = self.request(
            "POST",
            "/gateway/export/api/v1/exports",
            {
                "Cookie": f"bd_access_token={ACCESS}; csrftoken={CSRF}",
                "X-CSRFToken": CSRF,
                "Content-Type": "application/json",
            },
            body='{"format":"pdf"}',
        )

        self.assertEqual(response.status, 200)
        self.assertEqual(data["service"], "document-export-service")
        self.assertEqual(data["authorization"], f"Bearer {ACCESS}")
        self.assertEqual(data["body"], '{"format":"pdf"}')

    def test_unsafe_bearer_request_does_not_need_csrf(self):
        response, data = self.request(
            "POST",
            "/gateway/transfer/api/v1/transfers",
            {"Authorization": "Bearer explicit-token"},
            body="{}",
        )

        self.assertEqual(response.status, 200)
        self.assertEqual(data["authorization"], "Bearer explicit-token")

    def test_auth_route_passes_cookies_and_csrf_to_auth_without_bearer(self):
        response, data = self.request(
            "POST",
            "/gateway/auth/api/users/session/logout/",
            {"Cookie": f"bd_access_token={ACCESS}; csrftoken={CSRF}", "X-CSRFToken": CSRF},
            body="{}",
        )

        self.assertEqual(response.status, 200)
        self.assertEqual(data["service"], "auth-service")
        self.assertEqual(data["path"], "/api/users/session/logout/")
        self.assertIsNone(data["authorization"])
        self.assertIn("bd_access_token", data["cookie"])
        self.assertEqual(data["x_csrftoken"], CSRF)
        self.assertEqual(data["host"], f"127.0.0.1:{self.port}")

    def test_every_service_prefix_reaches_its_upstream(self):
        expected = {
            "auth": "auth-service",
            "rag-chat": "rag-document-chat-service",
            "rag-documents": "rag-document-embedding-service",
            "search": "document-search-service",
            "access": "document-access-service",
            "library": "document-library-service",
            "transfer": "document-transfer-service",
            "export": "document-export-service",
            "drive-import": "google-drive-import-service",
            "conversation": "conversation-service",
            "profile": "profile-service",
            "studio": "knowledge-studio-service",
            "agents": "agent-orchestrator-service",
            "workspace": "workspace-control-service",
        }
        for prefix, service in expected.items():
            response, data = self.request("GET", f"/gateway/{prefix}/health")
            self.assertEqual(response.status, 200, prefix)
            self.assertEqual(data["service"], service, prefix)
            self.assertEqual(data["path"], "/health", prefix)

    def test_unknown_service_and_dot_segments_are_rejected(self):
        self.assertEqual(self.request("GET", "/gateway/unknown/health")[0].status, 404)
        self.assertEqual(self.request("GET", "/gateway/search/../auth/x")[0].status, 400)
        self.assertEqual(self.request("GET", "/gateway/search/%2e%2e/admin/")[0].status, 400)
        self.assertEqual(self.request("GET", "/gateway/auth/api/%2E%2E/admin/")[0].status, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
