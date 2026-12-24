"""End-to-end synthetic HTTP flow. Refuses a DB outside the dedicated Compose project.

An administrator and two people sign in through KronIAM; the administrator approves them with the
same API the web uses. SQL only suspends one person and removes the fixtures.
"""

import io
import json
import os
import time
from uuid import uuid4

import httpx
import psycopg
from kroniam_login import sign_in
from pypdf import PdfReader

CONTROL = "workspace-control-service:8000"
PEOPLE = ("synthetic-demo-owner@example.com", "synthetic-demo-observer@example.com")


class SimulatedLostUploadResponse(Exception):
    """Verification-only fault after a real upload committed, before its ID is received."""


def run():
    if os.environ.get("RELEASE_VERIFICATION") != "bd-final-check":
        raise RuntimeError("Dedicated verification environment required")
    connection = psycopg.connect(
        host="postgres",
        dbname="documents_db",
        user="postgres",
        password=os.environ["PGPASSWORD"],
        autocommit=True,
    )
    marker = "synthetic-release-" + uuid4().hex
    filename = "blandskron-demo-" + marker + ".txt"
    documents, exports = [], []
    checks = []
    started = time.monotonic()
    client = httpx.Client(timeout=300, trust_env=False)

    def request(service, method, route, token=None, expected=200, **kwargs):
        print(f"Synthetic check: {service} {method} {route}", flush=True)
        headers = {"Authorization": "Bearer " + token} if token else {}
        response = client.request(
            method, "http://" + service + route, headers=headers, **kwargs
        )
        if response.status_code != expected:
            raise AssertionError(
                f"Synthetic {service} {route} expected {expected}, received {response.status_code}"
            )
        if os.environ.get("DEMO_LOST_UPLOAD_RESPONSE") == "1" and route == "/api/v1/documents/upload":
            raise SimulatedLostUploadResponse()
        return response

    def read_only_routes():
        yield "document-search-service:8000", "GET", "/api/v1/documents/search"
        yield "document-library-service:8000", "GET", "/api/v1/folders"
        yield "document-transfer-service:8000", "GET", "/api/v1/transfers"
        yield "conversation-service:8000", "GET", "/api/v1/conversations"
        yield "profile-service:8000", "GET", "/api/v1/profile"
        yield "google-drive-import-service:8000", "GET", "/api/v1/google-drive/connection"

    def every_service_rejects(token, expected):
        request(CONTROL, "GET", "/api/workspace/me/", token, expected=expected)
        for service, method, route in read_only_routes():
            request(service, method, route, token, expected=expected)
        for service, route in (
            ("rag-document-embedding-service:8000", f"/api/v1/documents/{documents[0]}/status"),
            ("document-access-service:8000", f"/api/v1/documents/{documents[0]}/content"),
            ("document-export-service:8000", f"/api/v1/exports/{exports[0]}/download"),
        ):
            request(service, "GET", route, token, expected=expected)
        request("rag-document-chat-service:8000", "POST", "/api/v1/chat/ask", token, expected=expected,
                json={"question": "Synthetic", "document_ids": documents})

    try:
        admin = sign_in(os.environ["INITIAL_ADMIN_EMAIL"])
        assert request(CONTROL, "GET", "/api/workspace/me/", admin).json()["is_superuser"]
        tokens = [sign_in(email) for email in PEOPLE]
        for token in tokens:
            request(CONTROL, "GET", "/api/workspace/me/", token, expected=403)
            request("document-search-service:8000", "GET", "/api/v1/documents/search", token, expected=403)
        checks.append("real KronIAM sign-in: the first administrator enters, two unknown people wait for approval")

        group = request(CONTROL, "POST", "/api/workspace/groups/", admin, expected=201, json={
            "name": marker, "permissions": ["view_documents", "upload_documents", "download_documents", "use_chat", "use_google_drive"],
        }).json()["group_id"]
        members = {member["email"]: member for member in request(CONTROL, "GET", "/api/workspace/members/", admin).json()}
        for email in PEOPLE:
            assert members[email]["status"] == "PENDING"
            request(CONTROL, "PATCH", f"/api/workspace/members/{members[email]['membership_id']}/", admin,
                    json={"status": "ACTIVE"})
            request(CONTROL, "POST", "/api/workspace/user-groups/", admin, expected=201,
                    json={"user_id": members[email]["principal_id"], "group_id": group})
        for token in tokens:
            request(CONTROL, "GET", "/api/workspace/me/", token)
            for service, method, route in read_only_routes():
                request(service, method, route, token)
        request(CONTROL, "GET", "/api/workspace/members/", tokens[0], expected=403)
        checks.append("approval and group permissions apply to the tokens already issued; members cannot administer")

        upload = request(
            "rag-document-embedding-service:8000",
            "POST",
            "/api/v1/documents/upload",
            tokens[0],
            files={
                "file": (
                    filename,
                    "El contrato sintético de demostración tiene una duración de 97 días.".encode(),
                    "text/plain",
                )
            },
            data={"process": "true"},
        ).json()
        documents.append(upload["document_id"])
        assert upload["status"] == "PROCESSED"
        checks.append(
            "upload, extraction, real local e5-small embeddings and PostgreSQL pgvector"
        )
        request(
            "rag-document-embedding-service:8000",
            "POST",
            f"/api/v1/documents/{documents[0]}/reindex",
            tokens[0],
        )
        for index, token in enumerate(tokens):
            found = request(
                "document-search-service:8000",
                "GET",
                "/api/v1/documents/search",
                token,
                params={"q": filename},
            ).json()
            assert (documents[0] in [row["document_id"] for row in found["items"]]) == (
                index == 0
            )
            answer = request(
                "rag-document-chat-service:8000",
                "POST",
                "/api/v1/chat/ask",
                token,
                json={
                    "question": "¿Cuántos días dura el contrato?",
                    "document_ids": documents,
                },
            ).json()
            assert (
                documents[0] in [source["document_id"] for source in answer["sources"]]
            ) == (index == 0)
            if index == 0:
                assert "97" in answer["answer"]
                owner_answer = answer
        checks.append(
            "owner-only search and RAG context; Groq HTTP transport simulated explicitly"
        )
        exported = request(
            "document-export-service:8000",
            "POST",
            "/api/v1/exports/chat-message/pdf",
            tokens[0],
            json={
                "title": "Demo sintética Blandskron",
                "question": "¿Cuántos días dura el contrato?",
                "answer": owner_answer["answer"],
                # Match the web adapter: search metadata stays in the chat response.
                "sources": [
                    {
                        "document_id": source["document_id"],
                        "chunk_id": source["chunk_id"],
                        "filename": source.get("filename") or "",
                        "content": source["content"],
                        "score": source["score"],
                        "page": source.get("page"),
                    }
                    for source in owner_answer["sources"]
                ],
            },
        ).json()
        exports.append(exported["export_id"])
        pdf = request(
            "document-export-service:8000",
            "GET",
            f"/api/v1/exports/{exports[0]}/download",
            tokens[0],
        )
        assert "application/pdf" in pdf.headers["content-type"]
        assert "97" in " ".join(
            page.extract_text() for page in PdfReader(io.BytesIO(pdf.content)).pages
        )
        request(
            "document-export-service:8000",
            "GET",
            f"/api/v1/exports/{exports[0]}/download",
            tokens[1],
            expected=404,
        )
        checks.append(
            "real Unicode PDF render/extraction/download; cross-owner download rejected"
        )
        request(CONTROL, "PATCH", f"/api/workspace/groups/{group}/", admin,
                json={"permissions": ["view_documents", "upload_documents", "download_documents"]})
        request("rag-document-chat-service:8000", "POST", "/api/v1/chat/ask", tokens[0], expected=403,
                json={"question": "Synthetic permission removed", "document_ids": documents})
        checks.append("removing a group permission immediately denies chat with the token already issued")
        connection.execute("UPDATE workspace_principals SET status='SUSPENDED' WHERE email=%s", (PEOPLE[0],))
        every_service_rejects(tokens[0], 403)
        checks.append("a suspended person is rejected by all eleven services with a valid KronIAM token")
        every_service_rejects("synthetic-invalid-token", 401)
        checks.append("a token KronIAM did not issue is rejected by all eleven services")
        print(
            json.dumps(
                {
                    "card": "DEMO-001",
                    "mode": "real KronIAM, embedding model and service HTTP/SQL; synthetic Groq transport",
                    "checks": checks,
                    "elapsed_seconds": round(time.monotonic() - started, 2),
                },
                ensure_ascii=False,
            )
        )
    finally:
        # Cleanup belongs only to these synthetic identities, never an entire volume/table.
        with connection.transaction():
            people = [row[0] for row in connection.execute(
                "SELECT principal_id FROM workspace_principals WHERE email=ANY(%s)", (list(PEOPLE),))]
            connection.execute("DELETE FROM document_exports WHERE export_id=ANY(%s)", (exports,))
            connection.execute(
                "DELETE FROM documents WHERE document_id=ANY(%s) OR (owner_user_id=ANY(%s) AND filename=%s)",
                (documents, people, filename),
            )
            connection.execute("DELETE FROM tenant_groups WHERE name=%s", (marker,))
            connection.execute("DELETE FROM tenant_memberships WHERE user_id=ANY(%s)", (people,))
            connection.execute("DELETE FROM workspace_principals WHERE principal_id=ANY(%s)", (people,))
        client.close()
        connection.close()


if __name__ == "__main__":
    try:
        run()
    except SimulatedLostUploadResponse:
        print("Synthetic lost upload response injected; cleanup completed.")
    else:
        if os.environ.get("DEMO_LOST_UPLOAD_RESPONSE") == "1":
            raise AssertionError("The expected synthetic fault was not reached.")
