#!/usr/bin/env python3
"""Auditable preflight, sanitized export, and external_sub reconciliation tool for Auth -> KronIAM (KIAM-F4-T01).

Strictly adheres to ADR-008:
- Never reads, logs, or exports password hashes, tokens, or secrets.
- Defaults to read-only `--dry-run` preflight mode.
- Detects missing/duplicate emails (KronIAM requires unique lowercase emails),
  unbackfilled principals, orphan memberships, and unmapped tenants.
- Supports `--reconcile-mapping <file.json>` to idempotently link
  `workspace_principals.(external_issuer, external_sub)` and `tenants.external_org_id`.
"""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
import hashlib
import os
from pathlib import Path
import sys
from typing import Any


@dataclass(frozen=True)
class LegacyUserRow:
    user_id: str
    username: str
    email: str
    display_name: str
    is_active: bool
    is_superuser: bool


@dataclass(frozen=True)
class PreflightIssue:
    code: str
    severity: str  # "error" | "warning"
    message: str
    subject: str = ""


@dataclass
class PreflightReport:
    generated_at: str
    total_legacy_users: int
    total_principals: int
    total_tenants: int
    issues: list[PreflightIssue] = field(default_factory=list)
    exportable_users: list[dict[str, Any]] = field(default_factory=list)

    @property
    def blocking_errors(self) -> list[PreflightIssue]:
        return [i for i in self.issues if i.severity == "error"]

    @property
    def ready(self) -> bool:
        return len(self.blocking_errors) == 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "generated_at": self.generated_at,
            "ready": self.ready,
            "summary": {
                "total_legacy_users": self.total_legacy_users,
                "total_principals": self.total_principals,
                "total_tenants": self.total_tenants,
                "blocking_errors": len(self.blocking_errors),
                "warnings": len([i for i in self.issues if i.severity == "warning"]),
                "exportable_users": len(self.exportable_users),
            },
            "issues": [
                {
                    "code": i.code,
                    "severity": i.severity,
                    "message": i.message,
                    "subject": i.subject,
                }
                for i in self.issues
            ],
            "users": self.exportable_users,
        }


def evaluate_preflight(
    legacy_users: list[LegacyUserRow],
    principal_ids: set[str],
    orphan_membership_user_ids: list[str],
    tenants: list[dict[str, Any]],
) -> PreflightReport:
    """Pure, deterministic preflight evaluator suitable for unit tests and live PostgreSQL runs."""
    report = PreflightReport(
        generated_at=datetime.now(timezone.utc).isoformat(),
        total_legacy_users=len(legacy_users),
        total_principals=len(principal_ids),
        total_tenants=len(tenants),
    )

    normalized_emails = [u.email.strip().lower() for u in legacy_users if u.email.strip()]
    email_counts = Counter(normalized_emails)

    for user in legacy_users:
        norm_email = user.email.strip().lower()
        if not norm_email or "@" not in norm_email:
            report.issues.append(
                PreflightIssue(
                    code="MISSING_OR_INVALID_EMAIL",
                    severity="error",
                    subject=f"user:{user.user_id}",
                    message=f"Legacy user id={user.user_id} ({user.username}) has missing or invalid email; KronIAM requires unique lowercase email.",
                )
            )
            continue

        if email_counts[norm_email] > 1:
            report.issues.append(
                PreflightIssue(
                    code="DUPLICATE_EMAIL",
                    severity="error",
                    subject=f"user:{user.user_id}",
                    message=f"Duplicate lowercase email '{norm_email}' detected across multiple auth_user rows.",
                )
            )
            continue

        if user.user_id not in principal_ids:
            report.issues.append(
                PreflightIssue(
                    code="MISSING_WORKSPACE_PRINCIPAL",
                    severity="warning",
                    subject=f"user:{user.user_id}",
                    message=f"Legacy user id={user.user_id} is not yet backfilled into public.workspace_principals (run 009_workspace_principals.sql).",
                )
            )

        report.exportable_users.append(
            {
                "principal_id": user.user_id,
                "email": norm_email,
                "display_name": (user.display_name or user.username or norm_email).strip(),
                "status": "invited" if user.is_active else "suspended",
            }
        )

    for orphan_uid in sorted(set(orphan_membership_user_ids)):
        report.issues.append(
            PreflightIssue(
                code="ORPHAN_TENANT_MEMBERSHIP",
                severity="error",
                subject=f"membership_user:{orphan_uid}",
                message=f"tenant_memberships references user_id='{orphan_uid}' missing from public.workspace_principals.",
            )
        )

    for tenant in tenants:
        if not str(tenant.get("external_org_id") or "").strip():
            report.issues.append(
                PreflightIssue(
                    code="UNMAPPED_TENANT_ORG",
                    severity="warning",
                    subject=f"tenant:{tenant.get('tenant_id', '')}",
                    message=f"Tenant '{tenant.get('name', '')}' ({tenant.get('tenant_id', '')}) has no external_org_id mapped to KronIAM yet.",
                )
            )

    return report


def validate_reconciliation_payload(payload: dict[str, Any]) -> tuple[str, list[dict[str, str]], list[dict[str, str]]]:
    """Validates a reconciliation mapping JSON produced after KronIAM import."""
    issuer = str(payload.get("external_issuer") or "").strip().rstrip("/")
    if not issuer.startswith(("http://", "https://")):
        raise ValueError("external_issuer must be a valid http(s) URL.")

    principals = payload.get("principals") or []
    tenants = payload.get("tenants") or []
    if not isinstance(principals, list) or not isinstance(tenants, list):
        raise ValueError("principals and tenants must be lists.")

    clean_principals: list[dict[str, str]] = []
    seen_subs: set[str] = set()
    for entry in principals:
        pid = str(entry.get("principal_id") or "").strip()
        sub = str(entry.get("external_sub") or "").strip()
        if not pid or not sub:
            raise ValueError("Every principal mapping requires non-empty principal_id and external_sub.")
        if sub in seen_subs:
            raise ValueError(f"Duplicate external_sub '{sub}' in reconciliation mapping.")
        seen_subs.add(sub)
        clean_principals.append({"principal_id": pid, "external_sub": sub})

    clean_tenants: list[dict[str, str]] = []
    seen_orgs: set[str] = set()
    for entry in tenants:
        tid = str(entry.get("tenant_id") or "").strip()
        org = str(entry.get("external_org_id") or "").strip()
        if not tid or not org:
            raise ValueError("Every tenant mapping requires non-empty tenant_id and external_org_id.")
        if org in seen_orgs:
            raise ValueError(f"Duplicate external_org_id '{org}' in reconciliation mapping.")
        seen_orgs.add(org)
        clean_tenants.append({"tenant_id": tid, "external_org_id": org})

    return issuer, clean_principals, clean_tenants


def _connect(database_url: str):
    import psycopg

    return psycopg.connect(database_url, connect_timeout=10)


def run_live_preflight(database_url: str) -> PreflightReport:
    with _connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id::text, username, COALESCE(email, ''),
                       NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), ''),
                       is_active, is_superuser
                FROM public.auth_user
                ORDER BY id ASC
                """
            )
            legacy_users = [
                LegacyUserRow(
                    user_id=row[0],
                    username=row[1] or "",
                    email=row[2] or "",
                    display_name=row[3] or "",
                    is_active=bool(row[4]),
                    is_superuser=bool(row[5]),
                )
                for row in cur.fetchall()
            ]

            cur.execute("SELECT principal_id FROM public.workspace_principals")
            principal_ids = {str(r[0]) for r in cur.fetchall()}

            cur.execute(
                """
                SELECT m.user_id
                FROM public.tenant_memberships m
                LEFT JOIN public.workspace_principals wp ON wp.principal_id = m.user_id
                WHERE wp.principal_id IS NULL
                """
            )
            orphan_ids = [str(r[0]) for r in cur.fetchall()]

            cur.execute("SELECT tenant_id, name, external_org_id FROM public.tenants WHERE status = 'ACTIVE'")
            tenants = [
                {"tenant_id": str(r[0]), "name": str(r[1]), "external_org_id": r[2]}
                for r in cur.fetchall()
            ]

    return evaluate_preflight(legacy_users, principal_ids, orphan_ids, tenants)


def import_records(organizations, people):
    """Keep the source IDs stable across retries, including renamed tenants."""
    for org_id, name in organizations:
        slug = "kd-" + hashlib.sha256(org_id.encode()).hexdigest()[:24]
        yield {"type": "organization", "id": org_id, "name": name, "slug": slug}
    for pid, email, name, active, subject, org_ids in people:
        if not org_ids or not email.strip():
            raise ValueError("Resolve missing organization or email before import.")
        record = {"type": "person", "id": pid, "email": email.strip(), "name": name,
                  "organizations": org_ids, "status": "invited" if active else "suspended"}
        if subject:
            record["identities"] = [{"issuer": "https://accounts.google.com", "sub": subject}]
        yield record


def export_jsonl(database_url: str) -> str:
    with _connect(database_url) as conn, conn.cursor() as cur:
        cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        cur.execute("SELECT tenant_id, name FROM public.tenants WHERE status='ACTIVE' ORDER BY tenant_id")
        organizations = cur.fetchall()
        cur.execute("""
            SELECT u.id::text, u.email, btrim(u.first_name || ' ' || u.last_name),
                   u.is_active, g.subject, ARRAY(
                       SELECT DISTINCT m.tenant_id FROM public.tenant_memberships m
                       JOIN public.tenants t USING (tenant_id)
                       WHERE m.user_id = u.id::text AND m.status='ACTIVE' AND t.status='ACTIVE'
                       ORDER BY m.tenant_id)
            FROM public.auth_user u
            LEFT JOIN public.users_googleidentity g ON g.user_id=u.id
            ORDER BY u.id
        """)
        return "".join(json.dumps(row, ensure_ascii=False) + "\n"
                       for row in import_records(organizations, cur.fetchall()))


def mapping_from_results(lines, issuer: str) -> dict:
    principals, tenants = [], []
    seen = set()
    for line in lines:
        row = json.loads(line)
        kind = row.get("kind") or row.get("type")
        source = row.get("id")
        target = row.get("kroniam_id")
        if not all(isinstance(v, str) and v.strip() for v in (source, target)):
            raise ValueError("Incomplete import result.")
        if (kind, source.strip()) in seen:
            raise ValueError("Duplicate source identity.")
        seen.add((kind, source.strip()))
        if kind == "person":
            principals.append({"principal_id": source, "external_sub": target})
        elif kind == "organization":
            tenants.append({"tenant_id": source, "external_org_id": target})
        else:
            raise ValueError("Unknown import result kind.")
    if not seen:
        raise ValueError("Empty import result.")
    mapping = {"external_issuer": issuer, "principals": principals, "tenants": tenants}
    validate_reconciliation_payload(mapping)
    return mapping


def run_live_reconciliation(database_url: str, mapping_path: Path, *, apply: bool) -> dict[str, int]:
    raw = json.loads(mapping_path.read_text(encoding="utf-8"))
    issuer, principals, tenants = validate_reconciliation_payload(raw)
    if not apply:
        return {"principals_planned": len(principals), "tenants_planned": len(tenants), "applied": 0}

    updated_principals = 0
    updated_tenants = 0
    with _connect(database_url) as conn:
        with conn.cursor() as cur:
            for item in principals:
                cur.execute(
                    """
                    UPDATE public.workspace_principals
                    SET external_issuer = %s, external_sub = %s, updated_at = NOW()
                    WHERE principal_id = %s
                    """,
                    (issuer, item["external_sub"], item["principal_id"]),
                )
                updated_principals += cur.rowcount
            for item in tenants:
                cur.execute(
                    """
                    UPDATE public.tenants
                    SET external_org_id = %s, updated_at = NOW()
                    WHERE tenant_id = %s
                    """,
                    (item["external_org_id"], item["tenant_id"]),
                )
                updated_tenants += cur.rowcount
        conn.commit()
    return {"principals_updated": updated_principals, "tenants_updated": updated_tenants, "applied": 1}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="KronDocs Auth -> KronIAM auditable migration & reconciliation tool.")
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL", ""),
        help="PostgreSQL connection string for documents_db.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional path to write the sanitized JSON preflight & user export manifest (zero passwords).",
    )
    parser.add_argument(
        "--reconcile-mapping",
        type=Path,
        default=None,
        help="Path to reconciliation JSON mapping principal_id -> external_sub and tenant_id -> external_org_id.",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Execute writes during --reconcile-mapping (default is read-only dry-run).",
    )
    parser.add_argument("--jsonl", type=Path, help="New private import-users JSONL file.")
    parser.add_argument("--import-results", type=Path, help="Convert successful import-users results.")
    parser.add_argument("--issuer", default=os.environ.get("KRONIAM_ISSUER", ""))
    args = parser.parse_args(argv)
    if args.import_results:
        if not args.output or args.apply or args.reconcile_mapping or args.jsonl:
            parser.error("--import-results requires --output and a separate reconciliation step")
        with args.import_results.open(encoding="utf-8-sig") as stream:
            mapping = mapping_from_results(stream, args.issuer)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(mapping, stream, indent=2)
        return 0
    if args.jsonl and (args.output or args.reconcile_mapping or args.apply):
        parser.error("--jsonl is a standalone export")

    if not args.database_url:
        print("ERROR: --database-url or DATABASE_URL is required.", file=sys.stderr)
        return 2

    if args.reconcile_mapping is not None:
        result = run_live_reconciliation(args.database_url, args.reconcile_mapping, apply=args.apply)
        print(json.dumps(result, indent=2))
        return 0

    report = run_live_preflight(args.database_url)
    if args.jsonl and report.ready:
        data = export_jsonl(args.database_url)
        with args.jsonl.open("x", encoding="utf-8") as stream:
            stream.write(data)
    payload = report.to_dict()
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(payload["summary"], indent=2))
    return 0 if report.ready else 1


if __name__ == "__main__":
    raise SystemExit(main())
