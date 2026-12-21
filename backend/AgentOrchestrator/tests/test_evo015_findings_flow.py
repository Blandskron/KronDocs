"""End-to-end HTTP and HITL authorization tests for EVO-015 document findings flow."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config.security import require_agent_user
from app.infrastructure.database.findings_repository import InMemoryFindingsRepository
from app.interfaces.api.v1 import runs_routes


def _build_client(monkeypatch, *, user: dict, findings_repo: InMemoryFindingsRepository) -> TestClient:
    monkeypatch.setenv("AGENTS_ENABLED", "true")
    monkeypatch.setattr(runs_routes, "_get_findings_repository", lambda: findings_repo)
    app = FastAPI()
    app.include_router(runs_routes.router)
    app.dependency_overrides[require_agent_user] = lambda: user
    return TestClient(app)


def test_findings_http_hitl_review_and_owner_tenant_isolation(monkeypatch) -> None:
    repo = InMemoryFindingsRepository()
    owner_a = {"user_id": "u-1", "active_tenant_id": "t-1", "raw_token": "tok-1"}
    owner_b = {"user_id": "u-2", "active_tenant_id": "t-1", "raw_token": "tok-2"}
    other_tenant = {"user_id": "u-1", "active_tenant_id": "t-2", "raw_token": "tok-3"}

    finding = repo.record_finding(
        tenant_id="t-1",
        owner_user_id="u-1",
        document_id="doc-100",
        category="expiration",
        severity="high",
        title="Vencimiento de contrato",
        summary="El contrato vence el 2026-12-31.",
        provenance_quote="vence el 2026-12-31",
        chunk_text="Clausula 5: Este contrato vence el 2026-12-31 sin renovacion automatica.",
        run_id="run-1",
        due_date="2026-12-31",
    )
    fid = finding["finding_id"]

    client_a = _build_client(monkeypatch, user=owner_a, findings_repo=repo)
    client_b = _build_client(monkeypatch, user=owner_b, findings_repo=repo)
    client_other_tenant = _build_client(monkeypatch, user=other_tenant, findings_repo=repo)

    # Owner A sees the finding; Owner B and Tenant 2 do not
    assert len(client_a.get("/api/v1/agents/findings").json()["items"]) == 1
    assert client_b.get("/api/v1/agents/findings").json()["items"] == []
    assert client_other_tenant.get("/api/v1/agents/findings").json()["items"] == []

    # Cross-owner / cross-tenant review is blocked with 404
    assert client_b.post(f"/api/v1/agents/findings/{fid}/review", json={"decision": "confirm"}).status_code == 404
    assert client_other_tenant.post(f"/api/v1/agents/findings/{fid}/review", json={"decision": "confirm"}).status_code == 404

    # Actioning before human confirmation is rejected with 409 Conflict
    premature = client_a.post(f"/api/v1/agents/findings/{fid}/action")
    assert premature.status_code == 409

    # Human confirmation transitions DETECTED -> CONFIRMED
    confirmed = client_a.post(f"/api/v1/agents/findings/{fid}/review", json={"decision": "confirm"})
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "CONFIRMED"

    # Now actioning transitions CONFIRMED -> ACTIONED
    actioned = client_a.post(f"/api/v1/agents/findings/{fid}/action")
    assert actioned.status_code == 200
    assert actioned.json()["status"] == "ACTIONED"


def test_repeat_analysis_preserves_review_and_evidence(monkeypatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    runs = runs_routes.InMemoryRunsRepository()
    monkeypatch.setattr(runs_routes, "_fallback_repo", runs)
    client = _build_client(monkeypatch, user={"user_id": "u", "active_tenant_id": "t"},
                           findings_repo=InMemoryFindingsRepository())
    run = runs.create_run(tenant_id="t", owner_user_id="u", mode="agent", goal="Revisar",
                          document_ids=["doc"], idempotency_key="analyze")
    run_id = run["run_id"]
    runs.update_run(run_id, status="SUCCEEDED", sources=[
        {"document_id": "doc", "chunk_index": 4, "quote": "Vence el 2030-01-01. Multa del 10%."}
    ])
    url = f"/api/v1/agents/runs/{run_id}/analyze"
    findings = client.post(url).json()["findings"]
    assert {item["category"] for item in findings} == {"risk", "expiration"}
    fid = findings[0]["finding_id"]
    assert client.post(f"/api/v1/agents/findings/{fid}/review", json={"decision": "confirm"}).is_success
    assert client.post(url).json()["findings"][0]["status"] == "CONFIRMED"
    assert len(client.get("/api/v1/agents/findings").json()["items"]) == 2
