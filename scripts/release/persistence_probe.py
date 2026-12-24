"""Synthetic lifecycle probe; state stays private inside one disposable test container."""
import json
import os
import sys
from pathlib import Path

import httpx
import psycopg
from kroniam_login import WEB_CLIENT_ID, sign_in


def run(phase):
    if os.environ.get("RELEASE_VERIFICATION") != "bd-final-check":
        raise RuntimeError("Dedicated synthetic verification required")
    email = os.environ["INITIAL_ADMIN_EMAIL"]
    if email != "synthetic-release-admin@example.com":
        raise RuntimeError("Refusing a non-synthetic administrator")
    state_file = Path("/tmp/closure-persistence.json")
    token = sign_in(email)
    with psycopg.connect(host="postgres", dbname="documents_db", user="postgres",
                         password=os.environ["PGPASSWORD"], autocommit=True) as db, httpx.Client(timeout=300, trust_env=False) as client:
        def request(service, method, route, **kwargs):
            response = client.request(method, "http://" + service + route,
                                      headers={"Authorization": "Bearer " + token}, **kwargs)
            if response.status_code != 200:
                raise AssertionError(f"Synthetic persistence operation failed: {service} {route} ({response.status_code})")
            return response

        person = request("workspace-control-service:8015", "GET", "/api/workspace/me/").json()
        if phase == "prepare":
            uploaded = request("rag-document-embedding-service:8000", "POST", "/api/v1/documents/upload",
                               files={"file": ("synthetic-persistence.txt", b"Synthetic persistence sentinel 97 days.", "text/plain")},
                               data={"process": "true"}).json()
            state_file.write_text(json.dumps({
                "person": person["id"], "tenant": person["active_tenant_id"],
                "client_id": WEB_CLIENT_ID.read_text(), "document_id": uploaded["document_id"],
            }), encoding="utf8")
        elif phase == "verify":
            state = json.loads(state_file.read_text(encoding="utf8"))
            # The same KronIAM account and registration, the same person and tenant, nothing duplicated.
            assert (person["id"], person["active_tenant_id"]) == (state["person"], state["tenant"])
            assert WEB_CLIENT_ID.read_text() == state["client_id"]
            for table in ("workspace_principals", "tenants", "tenant_memberships"):
                assert db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 1, table
            content = request("document-access-service:8000", "GET", f"/api/v1/documents/{state['document_id']}/download")
            assert b"Synthetic persistence sentinel" in content.content
        elif phase == "cleanup":
            if state_file.exists():
                # Own synthetic fixture only; no bulk table or volume deletion.
                document = json.loads(state_file.read_text(encoding="utf8"))["document_id"]
                request("document-access-service:8000", "DELETE", f"/api/v1/documents/{document}")
                db.execute("DELETE FROM document_deletions WHERE document_id=%s AND completed_at IS NOT NULL", (document,))
                db.execute("DELETE FROM audit_logs WHERE resource_type='DOCUMENT' AND resource_id=%s", (document,))
                state_file.unlink()
        else:
            raise ValueError("Unknown phase")
    print(json.dumps({"probe": "installation-persistence", "phase": phase, "result": "passed"}))


if __name__ == "__main__":
    run(sys.argv[1])
