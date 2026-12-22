"""Recorrido E2E sintético: login real de Auth, rol runtime de Transfer y PostgreSQL.

No es parte de pytest (no se llama test_*). Se ejecuta con el stack de desarrollo saludable:
    docker compose -f docker/docker-compose.yml run --rm --no-deps transfer-tests python tests/e2e_flow.py
Crea dos usuarios, un tenant y un documento sintéticos, recorre los seis endpoints y retira todo,
comprobando que no quedan filas. Nunca ejecutar contra producción.
"""

import base64
import hashlib
import os
import secrets
from uuid import uuid4

import httpx
import psycopg

marker = "synthetic-transfer-audit-" + uuid4().hex[:12]
password = secrets.token_urlsafe(24)
salt = secrets.token_hex(12)
digest = base64.b64encode(hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 1200000)).decode()
encoded = f"pbkdf2_sha256$1200000${salt}${digest}"
# La misma URL administrativa explícita de la suite; no se crea otra variable con secretos.
db = psycopg.connect(os.environ["TRANSFER_TEST_DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://"), autocommit=True)
http = httpx.Client(timeout=30, trust_env=False)
TRANSFER = "http://document-transfer-service:8000/api/v1"
for probe in ("http://auth-service:8001/api/users/me/", TRANSFER + "/health/db"):
    http.get(probe)  # falla pronto si el stack no está levantado
users, tenant, document, results = [], None, "doc-" + marker, []


def check(name, condition):
    results.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name, flush=True)


try:
    with db.transaction():
        tenant = db.execute("INSERT INTO tenants(name) VALUES(%s) RETURNING tenant_id", (marker,)).fetchone()[0]
        for suffix in ("owner", "other"):
            uid = db.execute(
                "INSERT INTO auth_user(username,password,first_name,last_name,email,is_superuser,is_staff,is_active,date_joined)"
                " VALUES(%s,%s,'','','',false,false,true,now()) RETURNING id", (marker + suffix, encoded)).fetchone()[0]
            users.append(uid)
            db.execute("INSERT INTO tenant_memberships(tenant_id,user_id,role) VALUES(%s,%s,'USER')", (tenant, str(uid)))
        db.execute("INSERT INTO documents(document_id,owner_user_id,tenant_id,filename,storage_path,mime_type)"
                   " VALUES(%s,%s,%s,'synthetic.txt','synthetic/' || %s,'text/plain')", (document, str(users[0]), tenant, marker))
    tokens = [http.post("http://auth-service:8001/api/users/login/", json={"username": marker + s, "password": password}).json()["access"]
              for s in ("owner", "other")]
    owner, other = ({"Authorization": "Bearer " + t} for t in tokens)
    check("real Auth login for two synthetic users", all(tokens))

    created = http.post(f"{TRANSFER}/transfers", headers=owner, json={
        "filename": "synthetic.txt", "direction": "UPLOAD", "status": "RUNNING", "progress": 15, "size_bytes": 512, "document_id": document})
    check("POST own document reference -> 200", created.status_code == 200)
    event = created.json()["transfer_id"]
    check("POST foreign document reference -> 404 without disclosure",
          http.post(f"{TRANSFER}/transfers", headers=other, json={"filename": "x", "direction": "UPLOAD", "document_id": document}).json()
          == {"detail": "Document not found."})
    check("PATCH stage 65 -> RUNNING", http.patch(f"{TRANSFER}/transfers/{event}", headers=owner, json={"progress": 65}).json()["progress"] == 65)
    check("PATCH by another user -> 404", http.patch(f"{TRANSFER}/transfers/{event}", headers=other, json={"progress": 70}).status_code == 404)
    reason = "😀" * 499 + "…"
    failed = http.patch(f"{TRANSFER}/transfers/{event}", headers=owner, json={"status": "FAILED", "metadata": {"error": reason}})
    check("PATCH FAILED with bounded web reason -> 200 keeps stage", failed.status_code == 200 and failed.json()["progress"] == 65)
    check("PATCH terminal reopen -> 409", http.patch(f"{TRANSFER}/transfers/{event}", headers=owner, json={"status": "RUNNING"}).status_code == 409)
    page = http.get(f"{TRANSFER}/transfers?limit=50&offset=0", headers=owner).json()
    check("GET owner page contains event", [row["transfer_id"] for row in page["items"]] == [event] and page["has_more"] is False)
    check("GET other user page is private", http.get(f"{TRANSFER}/transfers", headers=other).json()["items"] == [])
    active = http.post(f"{TRANSFER}/transfers", headers=owner, json={"filename": "active.txt", "direction": "DOWNLOAD", "status": "RUNNING", "progress": 40})
    cleared = http.delete(f"{TRANSFER}/transfers/history", headers=owner).json()
    check("DELETE history counts only terminal events", cleared == {"count": 1})
    remaining = [row["transfer_id"] for row in http.get(f"{TRANSFER}/transfers", headers=owner).json()["items"]]
    check("DELETE history keeps active event", remaining == [active.json()["transfer_id"]])
    check("DELETE history keeps the document", db.execute("SELECT count(*) FROM documents WHERE document_id=%s", (document,)).fetchone()[0] == 1)
    linked = http.post(f"{TRANSFER}/transfers", headers=owner, json={"filename": "linked.txt", "direction": "UPLOAD", "document_id": document}).json()
    db.execute("DELETE FROM documents WHERE document_id=%s", (document,))
    check("document delete sets journal reference to NULL (indexed FK)",
          db.execute("SELECT document_id FROM transfer_events WHERE transfer_id=%s", (linked["transfer_id"],)).fetchone()[0] is None)
finally:
    owners = [str(uid) for uid in users]
    db.execute("DELETE FROM transfer_events WHERE owner_user_id = ANY(%s)", (owners,))
    db.execute("DELETE FROM documents WHERE document_id=%s", (document,))
    if tenant:
        db.execute("DELETE FROM tenant_memberships WHERE tenant_id=%s", (tenant,))
        db.execute("DELETE FROM tenants WHERE tenant_id=%s", (tenant,))
    if users:
        # Auth registra los refresh emitidos en el login: se retiran antes que sus usuarios.
        db.execute("DELETE FROM token_blacklist_blacklistedtoken WHERE token_id IN"
                   " (SELECT id FROM token_blacklist_outstandingtoken WHERE user_id = ANY(%s))", (users,))
        db.execute("DELETE FROM token_blacklist_outstandingtoken WHERE user_id = ANY(%s)", (users,))
        db.execute("DELETE FROM auth_user WHERE id = ANY(%s)", (users,))
    left = db.execute("SELECT (SELECT count(*) FROM transfer_events WHERE owner_user_id = ANY(%s))"
                      " + (SELECT count(*) FROM auth_user WHERE username LIKE %s)"
                      " + (SELECT count(*) FROM tenants WHERE name=%s)", (owners, marker + "%", marker)).fetchone()[0]
    check("synthetic cleanup leaves no rows", left == 0)
failed = [name for name, ok in results if not ok]
print(f"{len(results) - len(failed)}/{len(results)} checks passed")
raise SystemExit(1 if failed else 0)
