"""Domain audit log sanitization, persistence, and scoped querying (KIAM-F1-T03)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext

SENSITIVE_KEYS = frozenset(
    {"api_key", "password", "secret", "token", "access", "refresh", "authorization", "secrets_encrypted"}
)


def sanitize_audit_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    if not isinstance(metadata, dict):
        return {}
    clean: dict[str, Any] = {}
    for key, value in metadata.items():
        if str(key).strip().lower() in SENSITIVE_KEYS:
            continue
        clean[str(key)] = sanitize_audit_metadata(value) if isinstance(value, dict) else value
    return clean


def record_audit_log(
    session: Session,
    *,
    action: str,
    resource_type: str,
    actor_user_id: str | None = None,
    tenant_id: str | None = None,
    resource_id: str | None = None,
    target_user_id: str | None = None,
    ip_address: str | None = None,
    user_agent: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> str:
    audit_id = str(uuid4())
    clean_metadata = sanitize_audit_metadata(metadata)
    session.execute(
        text(
            """
            INSERT INTO public.audit_logs (
                audit_id, tenant_id, actor_user_id, action, resource_type,
                resource_id, target_user_id, ip_address, user_agent, metadata, created_at
            )
            VALUES (
                :audit_id, :tenant_id, :actor_user_id, :action, :resource_type,
                :resource_id, :target_user_id, :ip_address, :user_agent, CAST(:metadata AS jsonb), :created_at
            )
            """
        ),
        {
            "audit_id": audit_id,
            "tenant_id": tenant_id,
            "actor_user_id": str(actor_user_id) if actor_user_id is not None else None,
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "target_user_id": str(target_user_id) if target_user_id is not None else None,
            "ip_address": ip_address,
            "user_agent": (user_agent or "")[:256] or None,
            "metadata": json.dumps(clean_metadata),
            "created_at": datetime.now(timezone.utc),
        },
    )
    return audit_id


def list_audit_logs(
    session: Session,
    principal: PrincipalContext,
    *,
    action_filter: str = "",
    resource_type_filter: str = "",
    oldest_first: bool = False,
    limit: int = 25,
    offset: int = 0,
) -> dict[str, Any]:
    clamped_limit = max(1, min(100, limit))
    clamped_offset = max(0, offset)

    where_clauses: list[str] = []
    params: dict[str, Any] = {}

    if not principal.is_platform_admin:
        admin_tenants = principal.tenant_admin_ids
        if not admin_tenants:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo administradores pueden consultar los registros de auditoría.",
            )
        where_clauses.append("tenant_id = ANY(:admin_tenants)")
        params["admin_tenants"] = admin_tenants

    clean_action = action_filter.strip()
    if clean_action:
        where_clauses.append("action = :action_filter")
        params["action_filter"] = clean_action

    clean_resource = resource_type_filter.strip()
    if clean_resource:
        where_clauses.append("resource_type = :resource_filter")
        params["resource_filter"] = clean_resource

    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

    total = int(
        session.execute(
            text(f"SELECT COUNT(*) FROM public.audit_logs {where_sql}"),
            params,
        ).scalar_one()
    )

    direction = "ASC" if oldest_first else "DESC"
    items: list[dict[str, Any]] = []
    if clamped_offset < total:
        rows = session.execute(
            text(
                f"""
                SELECT audit_id, tenant_id, actor_user_id, action, resource_type,
                       resource_id, target_user_id, metadata, created_at
                FROM public.audit_logs
                {where_sql}
                ORDER BY created_at {direction}, audit_id {direction}
                LIMIT :limit OFFSET :offset
                """
            ),
            {**params, "limit": clamped_limit, "offset": clamped_offset},
        ).mappings().all()

        for row in rows:
            created_at = row["created_at"]
            created_iso = created_at.isoformat() if isinstance(created_at, datetime) else str(created_at)
            items.append(
                {
                    "audit_id": row["audit_id"],
                    "tenant_id": row["tenant_id"],
                    "actor_user_id": row["actor_user_id"],
                    "action": row["action"],
                    "resource_type": row["resource_type"],
                    "resource_id": row["resource_id"],
                    "target_user_id": row["target_user_id"],
                    "metadata": sanitize_audit_metadata(row["metadata"]),
                    "created_at": created_iso,
                }
            )

    return {
        "total": total,
        "limit": clamped_limit,
        "offset": clamped_offset,
        "items": items,
    }
