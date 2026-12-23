"""Workspace governance: hierarchical tenant_areas, tenant_groups, permissions, and member directory (KIAM-F1-T04)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext
from app.domain.audit import record_audit_log

VALID_PERMISSION_CODES = frozenset(
    {
        "view_documents",
        "upload_documents",
        "delete_documents",
        "assign_documents",
        "sign_documents",
        "use_chat",
        "use_google_drive",
        "use_knowledge_studio",
        "use_agents",
        "manage_areas",
        "manage_groups",
        "view_audit_logs",
        "*",
    }
)


def _require_tenant_admin(principal: PrincipalContext, tenant_id: str) -> None:
    if principal.is_platform_admin:
        return
    if tenant_id not in principal.tenant_admin_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo administradores del espacio pueden gestionar áreas, grupos o directorio.",
        )


def _require_tenant_member(principal: PrincipalContext, tenant_id: str) -> None:
    if principal.is_platform_admin:
        return
    if not any(m.tenant_id == tenant_id and m.status == "ACTIVE" for m in principal.memberships):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No perteneces al espacio solicitado.",
        )


def _resolve_tenant(principal: PrincipalContext, requested_tenant_id: str | None) -> str:
    tenant_id = (requested_tenant_id or principal.active_tenant_id or "").strip()
    if not tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Se requiere especificar un espacio activo (tenant_id).",
        )
    return tenant_id


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    return value.isoformat() if isinstance(value, datetime) else str(value)


# --- Areas (hierarchical) ---


def list_tenant_areas(session: Session, principal: PrincipalContext, tenant_id: str | None = None) -> list[dict[str, Any]]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_member(principal, tid)
    rows = session.execute(
        text(
            """
            SELECT area_id, tenant_id, name, parent_area_id, metadata, created_at, updated_at
            FROM public.tenant_areas
            WHERE tenant_id = :tenant_id
            ORDER BY name ASC
            """
        ),
        {"tenant_id": tid},
    ).mappings().all()
    return [
        {
            "area_id": r["area_id"],
            "tenant_id": r["tenant_id"],
            "name": r["name"],
            "parent_area_id": r["parent_area_id"],
            "metadata": dict(r["metadata"] or {}),
            "created_at": _iso(r["created_at"]),
            "updated_at": _iso(r["updated_at"]),
        }
        for r in rows
    ]


def create_tenant_area(
    session: Session,
    principal: PrincipalContext,
    *,
    tenant_id: str | None,
    name: str,
    parent_area_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)

    if parent_area_id:
        parent = session.execute(
            text("SELECT area_id FROM public.tenant_areas WHERE area_id = :aid AND tenant_id = :tid"),
            {"aid": parent_area_id, "tid": tid},
        ).first()
        if parent is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Área padre no encontrada en este espacio.")

    area_id = str(uuid4())
    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            INSERT INTO public.tenant_areas (area_id, tenant_id, name, parent_area_id, metadata, created_at, updated_at)
            VALUES (:area_id, :tenant_id, :name, :parent_area_id, CAST(:metadata AS jsonb), :now, :now)
            """
        ),
        {
            "area_id": area_id,
            "tenant_id": tid,
            "name": name.strip(),
            "parent_area_id": parent_area_id,
            "metadata": json.dumps(metadata or {}),
            "now": now,
        },
    )
    record_audit_log(
        session,
        action="tenant_area_created",
        resource_type="tenant_area",
        resource_id=area_id,
        actor_user_id=principal.principal_id,
        tenant_id=tid,
        metadata={"name": name.strip(), "parent_area_id": parent_area_id},
    )
    session.commit()
    return {
        "area_id": area_id,
        "tenant_id": tid,
        "name": name.strip(),
        "parent_area_id": parent_area_id,
        "metadata": dict(metadata or {}),
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
    }


def delete_tenant_area(session: Session, principal: PrincipalContext, area_id: str) -> None:
    row = session.execute(
        text("SELECT area_id, tenant_id, name FROM public.tenant_areas WHERE area_id = :area_id"),
        {"area_id": area_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Área no encontrada.")
    _require_tenant_admin(principal, str(row["tenant_id"]))
    session.execute(text("DELETE FROM public.tenant_areas WHERE area_id = :area_id"), {"area_id": area_id})
    record_audit_log(
        session,
        action="tenant_area_deleted",
        resource_type="tenant_area",
        resource_id=area_id,
        actor_user_id=principal.principal_id,
        tenant_id=str(row["tenant_id"]),
        metadata={"name": row["name"]},
    )
    session.commit()


# --- Tenant Groups & Permissions ---


def list_tenant_groups(session: Session, principal: PrincipalContext, tenant_id: str | None = None) -> list[dict[str, Any]]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_member(principal, tid)
    groups = session.execute(
        text(
            """
            SELECT group_id, tenant_id, name, description, is_system, metadata, created_at, updated_at
            FROM public.tenant_groups
            WHERE tenant_id = :tenant_id
            ORDER BY name ASC
            """
        ),
        {"tenant_id": tid},
    ).mappings().all()

    perms = session.execute(
        text(
            """
            SELECT gp.group_id, gp.permission_code
            FROM public.tenant_group_permissions gp
            JOIN public.tenant_groups g ON g.group_id = gp.group_id
            WHERE g.tenant_id = :tenant_id
            ORDER BY gp.permission_code ASC
            """
        ),
        {"tenant_id": tid},
    ).mappings().all()

    perm_map: dict[str, list[str]] = {}
    for p in perms:
        perm_map.setdefault(str(p["group_id"]), []).append(str(p["permission_code"]))

    return [
        {
            "group_id": g["group_id"],
            "tenant_id": g["tenant_id"],
            "name": g["name"],
            "description": g["description"],
            "is_system": bool(g["is_system"]),
            "permissions": perm_map.get(str(g["group_id"]), []),
            "metadata": dict(g["metadata"] or {}),
            "created_at": _iso(g["created_at"]),
            "updated_at": _iso(g["updated_at"]),
        }
        for g in groups
    ]


def create_tenant_group(
    session: Session,
    principal: PrincipalContext,
    *,
    tenant_id: str | None,
    name: str,
    description: str | None = None,
    permissions: list[str] | None = None,
) -> dict[str, Any]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)

    clean_perms = sorted({p.strip() for p in (permissions or []) if p and p.strip()})
    invalid = [p for p in clean_perms if p not in VALID_PERMISSION_CODES]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Permisos no reconocidos: {', '.join(invalid)}",
        )

    group_id = str(uuid4())
    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            INSERT INTO public.tenant_groups (group_id, tenant_id, name, description, is_system, metadata, created_at, updated_at)
            VALUES (:group_id, :tenant_id, :name, :description, FALSE, '{}'::jsonb, :now, :now)
            """
        ),
        {
            "group_id": group_id,
            "tenant_id": tid,
            "name": name.strip(),
            "description": description,
            "now": now,
        },
    )
    for perm in clean_perms:
        session.execute(
            text(
                """
                INSERT INTO public.tenant_group_permissions (permission_id, group_id, permission_code, created_at)
                VALUES (:pid, :gid, :code, :now)
                ON CONFLICT (group_id, permission_code) DO NOTHING
                """
            ),
            {"pid": str(uuid4()), "gid": group_id, "code": perm, "now": now},
        )
    record_audit_log(
        session,
        action="tenant_group_created",
        resource_type="tenant_group",
        resource_id=group_id,
        actor_user_id=principal.principal_id,
        tenant_id=tid,
        metadata={"name": name.strip(), "permissions": clean_perms},
    )
    session.commit()
    return {
        "group_id": group_id,
        "tenant_id": tid,
        "name": name.strip(),
        "description": description,
        "is_system": False,
        "permissions": clean_perms,
        "metadata": {},
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
    }


def assign_user_to_group(
    session: Session,
    principal: PrincipalContext,
    *,
    tenant_id: str | None,
    user_id: str,
    group_id: str,
) -> dict[str, Any]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)

    group = session.execute(
        text("SELECT group_id FROM public.tenant_groups WHERE group_id = :gid AND tenant_id = :tid"),
        {"gid": group_id, "tid": tid},
    ).first()
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grupo no encontrado en este espacio.")

    member = session.execute(
        text("SELECT membership_id FROM public.tenant_memberships WHERE tenant_id = :tid AND user_id = :uid AND status = 'ACTIVE'"),
        {"tid": tid, "uid": user_id},
    ).first()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Miembro activo no encontrado en este espacio.")

    user_group_id = str(uuid4())
    now = datetime.now(timezone.utc)
    session.execute(
        text(
            """
            INSERT INTO public.tenant_user_groups (user_group_id, tenant_id, user_id, group_id, created_at)
            VALUES (:ugid, :tid, :uid, :gid, :now)
            ON CONFLICT (tenant_id, user_id, group_id) DO NOTHING
            """
        ),
        {"ugid": user_group_id, "tid": tid, "uid": user_id, "gid": group_id, "now": now},
    )
    record_audit_log(
        session,
        action="tenant_user_group_assigned",
        resource_type="tenant_group",
        resource_id=group_id,
        actor_user_id=principal.principal_id,
        target_user_id=user_id,
        tenant_id=tid,
        metadata={"group_id": group_id},
    )
    session.commit()
    return {"tenant_id": tid, "user_id": user_id, "group_id": group_id}


# --- Workspace Member Directory (via workspace_principals) ---


def list_workspace_members(
    session: Session, principal: PrincipalContext, tenant_id: str | None = None
) -> list[dict[str, Any]]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_member(principal, tid)
    rows = session.execute(
        text(
            """
            SELECT tm.membership_id, tm.tenant_id, tm.user_id, tm.area_id, tm.role, tm.status,
                   wp.email, wp.display_name, wp.status AS principal_status
            FROM public.tenant_memberships tm
            LEFT JOIN public.workspace_principals wp ON wp.principal_id = tm.user_id
            WHERE tm.tenant_id = :tenant_id
            ORDER BY tm.created_at ASC
            """
        ),
        {"tenant_id": tid},
    ).mappings().all()
    return [
        {
            "membership_id": r["membership_id"],
            "tenant_id": r["tenant_id"],
            "principal_id": r["user_id"],
            "area_id": r["area_id"],
            "role": r["role"],
            "status": r["status"],
            "email": r["email"] or "",
            "display_name": r["display_name"] or "",
            "principal_status": r["principal_status"] or "ACTIVE",
        }
        for r in rows
    ]
