"""Recorrido E2E sintético: login real de Auth, servicio de ingesta en ejecución, modelo E5 y PostgreSQL.

No es parte de pytest (no se llama test_*). Se ejecuta con el stack de desarrollo saludable:
    docker compose -f docker/docker-compose.yml run --rm --no-deps embedding-tests python tests/e2e_flow.py
Crea un tenant y tres usuarios sintéticos, recorre los endpoints y retira filas y originales. Los
originales los escribe el servicio en su volumen: el script imprime sus rutas (CLEANUP_FILE) para
borrarlos desde el host. Nunca ejecutar contra producción.
"""

import base64
import hashlib
import io
import os
import secrets
import time
import zipfile
from uuid import uuid4

import httpx2 as httpx
import psycopg

marker = "synthetic-embedding-audit-" + uuid4().hex[:12]
password = secrets.token_urlsafe(24)
salt = secrets.token_hex(12)
digest = base64.b64encode(hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 1200000)).decode()
encoded = f"pbkdf2_sha256$1200000${salt}${digest}"
db = psycopg.connect(os.environ["EMBEDDING_TEST_DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://"), autocommit=True)
http = httpx.Client(timeout=120, trust_env=False)
API = "http://rag-document-embedding-service:8000/api/v1"
http.get(API + "/health")  # falla pronto si el stack no está levantado
users, tenants, results, timings = [], [], [], {}


def check(name, condition):
    results.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name, flush=True)


def upload(headers, filename, content, mime):
    started = time.perf_counter()
    response = http.post(f"{API}/documents/upload", headers=headers, files={"file": (filename, content, mime)})
    return response, time.perf_counter() - started


try:
    with db.transaction():
        for name in ("home", "foreign"):
            tenants.append(db.execute("INSERT INTO tenants(name) VALUES(%s) RETURNING tenant_id", (f"{marker}-{name}",)).fetchone()[0])
        for suffix, tenant, role in (("admin", 0, "TENANT_ADMIN"), ("reader", 0, "USER"), ("outsider", 1, "TENANT_ADMIN")):
            uid = db.execute(
                "INSERT INTO auth_user(username,password,first_name,last_name,email,is_superuser,is_staff,is_active,date_joined)"
                " VALUES(%s,%s,'','','',false,false,true,now()) RETURNING id", (marker + suffix, encoded)).fetchone()[0]
            users.append(uid)
            db.execute("INSERT INTO tenant_memberships(tenant_id,user_id,role) VALUES(%s,%s,%s)", (tenants[tenant], str(uid), role))
    tokens = [http.post("http://auth-service:8001/api/users/login/", json={"username": marker + s, "password": password}).json()["access"]
              for s in ("admin", "reader", "outsider")]
    admin, reader, outsider = ({"Authorization": "Bearer " + t} for t in tokens)
    check("real Auth login for three synthetic users", all(tokens))

    check("GET /health/ai -> 200 with model and OCR present", http.get(API + "/health/ai").status_code == 200)
    check("GET /health/db -> 200 with runtime role", http.get(API + "/health/db").status_code == 200)

    first, timings["first_upload_s"] = upload(admin, "politica.md", "# Política sintética\n\nTexto de prueba uno.".encode(), "application/octet-stream")
    check("POST upload .md sent as octet-stream -> PROCESSED as text/markdown",
          first.status_code == 200 and first.json()["status"] == "PROCESSED" and first.json()["mime_type"] == "text/markdown")
    second, timings["second_upload_s"] = upload(admin, "manual.txt", "Manual sintético. Segundo documento.".encode(), "text/plain")
    check("POST second upload -> PROCESSED", second.status_code == 200 and second.json()["status"] == "PROCESSED")
    # On a failed first upload keep going with the second one, so every check still reports.
    document = (first.json() if first.status_code == 200 else second.json()).get("document_id", "missing")
    print(f"BASELINE first upload -> {first.status_code} {first.json().get('detail', '')}", flush=True)
    chunks = db.execute("SELECT count(*), min(embedding_model) FROM document_embeddings WHERE document_id=%s", (document,)).fetchone()
    check("upload stores E5 chunks", chunks[0] >= 1 and chunks[1] == "intfloat/multilingual-e5-small")

    before = db.execute("SELECT count(*) FROM documents WHERE tenant_id=%s", (tenants[0],)).fetchone()[0]
    rejected, _ = upload(admin, "vault.zip", b"PK\x03\x04synthetic", "application/zip")
    after = db.execute("SELECT count(*) FROM documents WHERE tenant_id=%s", (tenants[0],)).fetchone()[0]
    check("POST upload .zip -> 415 and nothing registered", rejected.status_code == 415 and before == after)
    check("POST upload without upload permission -> 403",
          upload(reader, "x.txt", b"synthetic", "text/plain")[0].status_code == 403)

    check("GET status by owner -> PROCESSED",
          http.get(f"{API}/documents/{document}/status", headers=admin).json().get("status") == "PROCESSED")
    check("GET status from another tenant -> 404",
          http.get(f"{API}/documents/{document}/status", headers=outsider).status_code == 404)
    check("GET status of a private document by tenant USER -> 404",
          http.get(f"{API}/documents/{document}/status", headers=reader).status_code == 404)
    check("POST reindex by owner -> PROCESSED",
          http.post(f"{API}/documents/{document}/reindex", headers=admin).json() == {"document_id": document, "status": "PROCESSED"})
    check("POST process from another tenant -> 404",
          http.post(f"{API}/documents/{document}/process", headers=outsider).status_code == 404)

    batch_response = http.post(f"{API}/documents/import-batch", headers=admin, files=[
        ("files", ("vacia.md", b"   ", "text/markdown")),
        ("files", ("buena.md", f"# Nota {marker}".encode(), "text/markdown")),
        ("files", ("grande.md", b"#" + b"a" * (5 * 1024 * 1024), "text/markdown")),
    ])
    batch = batch_response.json() if batch_response.status_code == 200 else {"items": []}
    print(f"BASELINE import-batch -> {batch_response.status_code}", flush=True)
    check("POST import-batch isolates an empty note and rejects an oversized one",
          (batch.get("created"), batch.get("failed"), batch.get("rejected")) == (1, 1, 1)
          and [item.get("reason") for item in batch["items"]] == ["EXTRACTION_FAILED", None, "FILE_TOO_LARGE"])
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as handle:
        handle.writestr("vault/otra.md", f"# Otra {marker}")
        handle.writestr("../fuera.md", "x")
    zipped = http.post(f"{API}/documents/import-batch", headers=admin,
                       files={"files": ("vault.zip", archive.getvalue(), "application/zip")}).json()
    check("POST import-batch ZIP imports and rejects traversal",
          (zipped.get("created"), zipped.get("rejected")) == (1, 1))

    # Points at the shared originals volume (every tenant's files): it must never be listed.
    sync = http.post(f"{API}/documents/sync-local/preview", headers=admin, json={"root_dir": "/app/documents"})
    if sync.status_code == 200:
        print(f"BASELINE sync-local preview listed {len(sync.json().get('added', []))} originals of the shared volume", flush=True)
    check("POST sync-local is disabled without LOCAL_SYNC_BASE_PATH -> 404", sync.status_code == 404)
    check("POST internal embed-query is disabled without token -> 404",
          http.post(f"{API}/internal/embed-query", json={"text": "consulta"}).status_code == 404)
    preflight = http.options(f"{API}/documents/upload", headers={
        "Origin": "http://localhost:3000", "Access-Control-Request-Method": "PUT"})
    check("CORS preflight refuses unused methods", preflight.status_code == 400)
finally:
    for row in db.execute("SELECT storage_path FROM documents WHERE tenant_id = ANY(%s) OR owner_user_id = ANY(%s)",
                          (tenants, [str(uid) for uid in users])).fetchall():
        print("CLEANUP_FILE " + row[0])
    owners = [str(uid) for uid in users]
    db.execute("DELETE FROM documents WHERE tenant_id = ANY(%s) OR owner_user_id = ANY(%s)", (tenants, owners))
    db.execute("DELETE FROM tenant_memberships WHERE tenant_id = ANY(%s)", (tenants,))
    db.execute("DELETE FROM tenants WHERE tenant_id = ANY(%s)", (tenants,))
    if users:
        db.execute("DELETE FROM token_blacklist_blacklistedtoken WHERE token_id IN"
                   " (SELECT id FROM token_blacklist_outstandingtoken WHERE user_id = ANY(%s))", (users,))
        db.execute("DELETE FROM token_blacklist_outstandingtoken WHERE user_id = ANY(%s)", (users,))
        db.execute("DELETE FROM auth_user WHERE id = ANY(%s)", (users,))
    left = db.execute("SELECT (SELECT count(*) FROM documents WHERE owner_user_id = ANY(%s))"
                      " + (SELECT count(*) FROM auth_user WHERE username LIKE %s)"
                      " + (SELECT count(*) FROM tenants WHERE name LIKE %s)", (owners, marker + "%", marker + "%")).fetchone()[0]
    check("synthetic cleanup leaves no rows", left == 0)
print("TIMINGS " + " ".join(f"{key}={value:.3f}" for key, value in timings.items()))
failed = [name for name, ok in results if not ok]
print(f"{len(results) - len(failed)}/{len(results)} checks passed")
raise SystemExit(1 if failed else 0)
