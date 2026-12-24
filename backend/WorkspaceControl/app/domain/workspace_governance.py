"""Workspace governance: hierarchical tenant_areas, tenant_groups, permissions, and member directory (KIAM-F1-T04)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import kroniam
from app.config.security import PrincipalContext
from app.config.settings import Settings
from app.domain.audit import record_audit_log

VALID_PERMISSION_CODES = frozenset(
    {
        "view_documents",
        "upload_documents",
        "download_documents",
        "delete_documents",
        "assign_documents",
        "approve_documents",
        "reject_documents",
        "sign_documents",
        "manage_documents",
        "manage_users",
        "use_chat",
        "use_google_drive",
        "use_sharepoint",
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


def _clean_permissions(permissions: list[str] | None) -> list[str]:
    clean = sorted({p.strip() for p in (permissions or []) if p and p.strip()})
    invalid = [p for p in clean if p not in VALID_PERMISSION_CODES]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Permisos no reconocidos: {', '.join(invalid)}",
        )
    return clean


def _set_group_permissions(session: Session, group_id: str, permissions: list[str]) -> None:
    session.execute(
        text("DELETE FROM public.tenant_group_permissions WHERE group_id = :gid"), {"gid": group_id}
    )
    for code in permissions:
        session.execute(
            text("INSERT INTO public.tenant_group_permissions (group_id, permission_code) VALUES (:gid, :code)"),
            {"gid": group_id, "code": code},
        )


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

    clean_perms = _clean_permissions(permissions)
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
    _set_group_permissions(session, group_id, clean_perms)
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


def _can_assign_documents(session: Session, principal: PrincipalContext, tenant_id: str) -> bool:
    return bool(session.scalar(
        text(
            """
            SELECT EXISTS (
                SELECT 1 FROM public.tenant_user_groups ug
                JOIN public.tenant_group_permissions gp ON gp.group_id = ug.group_id
                WHERE ug.tenant_id = :tenant_id AND ug.user_id = :user_id
                  AND gp.permission_code IN ('assign_documents', '*')
            )
            """
        ),
        {"tenant_id": tenant_id, "user_id": principal.principal_id},
    ))


def list_workspace_members(
    session: Session, principal: PrincipalContext, tenant_id: str | None = None
) -> list[dict[str, Any]]:
    """Administrators see everyone; whoever assigns documents only sees the active people."""
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_member(principal, tid)
    manages = principal.is_platform_admin or tid in principal.tenant_admin_ids
    if not manages and not _can_assign_documents(session, principal, tid):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permiso para ver a las personas de este espacio.",
        )
    rows = session.execute(
        text(
            """
            SELECT tm.membership_id, tm.tenant_id, tm.user_id, tm.area_id, tm.role, tm.status,
                   wp.email, wp.display_name, wp.status AS principal_status, wp.is_platform_admin,
                   a.name AS area_name
            FROM public.tenant_memberships tm
            LEFT JOIN public.workspace_principals wp ON wp.principal_id = tm.user_id
            LEFT JOIN public.tenant_areas a ON a.area_id = tm.area_id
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
            "area_name": r["area_name"],
            "role": r["role"],
            "status": r["status"],
            "email": r["email"] or "",
            "display_name": r["display_name"] or "",
            "principal_status": r["principal_status"] or "ACTIVE",
            "is_platform_admin": bool(r["is_platform_admin"]),
        }
        for r in rows
        if manages or (r["status"] == "ACTIVE" and r["principal_status"] == "ACTIVE")
    ]


ROLES = frozenset({"TENANT_ADMIN", "LEADER", "USER"})
MEMBERSHIP_STATUSES = frozenset({"ACTIVE", "PENDING", "DISABLED"})
TENANT_STATUSES = frozenset({"ACTIVE", "SUSPENDED", "DISABLED"})


def _not_found(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)


def _choice(value: str, allowed: frozenset[str], name: str) -> str:
    if value not in allowed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Valor no válido para {name}.")
    return value


def _require_area(session: Session, tenant_id: str, area_id: str | None) -> None:
    if area_id and session.execute(
        text("SELECT 1 FROM public.tenant_areas WHERE area_id = :aid AND tenant_id = :tid"),
        {"aid": area_id, "tid": tenant_id},
    ).first() is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="El área no pertenece a este espacio.")


def _membership_for_update(session: Session, principal: PrincipalContext, membership_id: str) -> Any:
    row = session.execute(
        text("""
            SELECT membership_id, tenant_id, user_id, area_id, role, status
            FROM public.tenant_memberships WHERE membership_id = :id FOR UPDATE
        """),
        {"id": membership_id},
    ).mappings().first()
    if row is None or (not principal.is_platform_admin and row["tenant_id"] not in principal.tenant_admin_ids):
        raise _not_found("Acceso no encontrado.")
    if row["user_id"] == principal.principal_id and not principal.is_platform_admin:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="No puedes cambiar tu propio acceso.")
    return row


def _member(session: Session, principal: PrincipalContext, tenant_id: str, membership_id: str) -> dict[str, Any]:
    members = list_workspace_members(session, principal, tenant_id)
    return next(item for item in members if item["membership_id"] == membership_id)


def update_membership(
    session: Session, principal: PrincipalContext, membership_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    row = _membership_for_update(session, principal, membership_id)
    values = {key: changes.get(key, row[key]) for key in ("role", "status", "area_id")}
    _choice(values["role"], ROLES, "rol")
    _choice(values["status"], MEMBERSHIP_STATUSES, "estado")
    values["area_id"] = values["area_id"] or None
    _require_area(session, row["tenant_id"], values["area_id"])
    session.execute(
        text("""
            UPDATE public.tenant_memberships SET role = :role, status = :status, area_id = :area_id
            WHERE membership_id = :id
        """),
        {**values, "id": membership_id},
    )
    record_audit_log(
        session, action="tenant_membership_updated", resource_type="tenant_membership", resource_id=membership_id,
        actor_user_id=principal.principal_id, target_user_id=row["user_id"], tenant_id=row["tenant_id"],
        metadata={"previous": {key: row[key] for key in values}, **values},
    )
    session.commit()
    return _member(session, principal, row["tenant_id"], membership_id)


def delete_membership(session: Session, principal: PrincipalContext, membership_id: str) -> None:
    row = _membership_for_update(session, principal, membership_id)
    target = {"tenant": row["tenant_id"], "user": row["user_id"]}
    session.execute(
        text("DELETE FROM public.tenant_user_groups WHERE tenant_id = :tenant AND user_id = :user"), target
    )
    session.execute(text("DELETE FROM public.tenant_memberships WHERE membership_id = :id"), {"id": membership_id})
    record_audit_log(
        session, action="tenant_membership_deleted", resource_type="tenant_membership", resource_id=membership_id,
        actor_user_id=principal.principal_id, target_user_id=row["user_id"], tenant_id=row["tenant_id"],
        metadata={"role": row["role"]},
    )
    session.commit()


def update_tenant_area(
    session: Session, principal: PrincipalContext, area_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    row = session.execute(
        text("SELECT area_id, tenant_id, name, parent_area_id FROM public.tenant_areas WHERE area_id = :id FOR UPDATE"),
        {"id": area_id},
    ).mappings().first()
    if row is None:
        raise _not_found("Área no encontrada.")
    _require_tenant_admin(principal, row["tenant_id"])
    values = {key: changes.get(key, row[key]) for key in ("name", "parent_area_id")}
    values["parent_area_id"] = values["parent_area_id"] or None
    _require_area(session, row["tenant_id"], values["parent_area_id"])
    session.execute(
        text("UPDATE public.tenant_areas SET name = :name, parent_area_id = :parent_area_id WHERE area_id = :id"),
        {**values, "id": area_id},
    )
    record_audit_log(
        session, action="tenant_area_updated", resource_type="tenant_area", resource_id=area_id,
        actor_user_id=principal.principal_id, tenant_id=row["tenant_id"], metadata=values,
    )
    session.commit()
    return next(item for item in list_tenant_areas(session, principal, row["tenant_id"]) if item["area_id"] == area_id)


def _group_for_update(session: Session, principal: PrincipalContext, group_id: str) -> Any:
    row = session.execute(
        text("""
            SELECT group_id, tenant_id, name, description, is_system
            FROM public.tenant_groups WHERE group_id = :id FOR UPDATE
        """),
        {"id": group_id},
    ).mappings().first()
    if row is None:
        raise _not_found("Grupo no encontrado.")
    _require_tenant_admin(principal, row["tenant_id"])
    return row


def update_tenant_group(
    session: Session, principal: PrincipalContext, group_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    row = _group_for_update(session, principal, group_id)
    values = {key: changes.get(key, row[key]) for key in ("name", "description")}
    permissions = _clean_permissions(changes["permissions"]) if changes.get("permissions") is not None else None
    session.execute(
        text("UPDATE public.tenant_groups SET name = :name, description = :description WHERE group_id = :id"),
        {**values, "id": group_id},
    )
    if permissions is not None:
        _set_group_permissions(session, group_id, permissions)
    record_audit_log(
        session, action="tenant_group_updated", resource_type="tenant_group", resource_id=group_id,
        actor_user_id=principal.principal_id, tenant_id=row["tenant_id"],
        metadata={**values, "permissions": permissions},
    )
    session.commit()
    return next(g for g in list_tenant_groups(session, principal, row["tenant_id"]) if g["group_id"] == group_id)


def delete_tenant_group(session: Session, principal: PrincipalContext, group_id: str) -> None:
    row = _group_for_update(session, principal, group_id)
    if row["is_system"]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Los grupos del sistema no se eliminan.")
    session.execute(text("DELETE FROM public.tenant_groups WHERE group_id = :id"), {"id": group_id})
    record_audit_log(
        session, action="tenant_group_deleted", resource_type="tenant_group", resource_id=group_id,
        actor_user_id=principal.principal_id, tenant_id=row["tenant_id"], metadata={"name": row["name"]},
    )
    session.commit()


def list_user_groups(session: Session, principal: PrincipalContext, tenant_id: str | None = None) -> list[dict]:
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)
    rows = session.execute(
        text("""
            SELECT ug.user_group_id, ug.tenant_id, ug.user_id, ug.group_id, g.name AS group_name
            FROM public.tenant_user_groups ug JOIN public.tenant_groups g ON g.group_id = ug.group_id
            WHERE ug.tenant_id = :tenant ORDER BY g.name, ug.user_id
        """),
        {"tenant": tid},
    ).mappings().all()
    return [dict(row) for row in rows]


def remove_user_from_group(session: Session, principal: PrincipalContext, user_group_id: str) -> None:
    row = session.execute(
        text("SELECT tenant_id, user_id, group_id FROM public.tenant_user_groups WHERE user_group_id = :id FOR UPDATE"),
        {"id": user_group_id},
    ).mappings().first()
    if row is None:
        raise _not_found("Asignación no encontrada.")
    _require_tenant_admin(principal, row["tenant_id"])
    session.execute(text("DELETE FROM public.tenant_user_groups WHERE user_group_id = :id"), {"id": user_group_id})
    record_audit_log(
        session, action="tenant_user_group_removed", resource_type="tenant_group", resource_id=row["group_id"],
        actor_user_id=principal.principal_id, target_user_id=row["user_id"], tenant_id=row["tenant_id"],
    )
    session.commit()


# --- Tenants and people (KronIAM organizations and subjects) ---

_TENANT_COLUMNS = "tenant_id, name, tax_id, status, external_org_id"


def _require_platform_admin(principal: PrincipalContext) -> None:
    if not principal.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Solo la administración de la plataforma puede hacerlo."
        )


def list_tenants(session: Session, principal: PrincipalContext) -> list[dict[str, Any]]:
    rows = session.execute(
        text(f"SELECT {_TENANT_COLUMNS} FROM public.tenants WHERE :all OR tenant_id = :active ORDER BY name"),
        {"all": principal.is_platform_admin, "active": principal.active_tenant_id},
    ).mappings().all()
    return [dict(row) for row in rows]


def save_tenant(
    session: Session, principal: PrincipalContext, changes: dict[str, Any], tenant_id: str | None = None
) -> dict[str, Any]:
    """Creates a tenant or updates `tenant_id`. The external organization decides who can enter it."""
    _require_platform_admin(principal)
    current: Any = {"name": "", "tax_id": None, "status": "ACTIVE", "external_org_id": None}
    if tenant_id is not None:
        current = session.execute(
            text(f"SELECT {_TENANT_COLUMNS} FROM public.tenants WHERE tenant_id = :id FOR UPDATE"), {"id": tenant_id}
        ).mappings().first()
        if current is None:
            raise _not_found("Espacio no encontrado.")
    values = {key: changes.get(key, current[key]) for key in ("name", "tax_id", "status", "external_org_id")}
    _choice(values["status"], TENANT_STATUSES, "estado")
    values["external_org_id"] = (values["external_org_id"] or "").strip() or None
    action = "tenant_created" if tenant_id is None else "tenant_updated"
    if tenant_id is None:
        tenant_id = str(uuid4())
        statement = """
            INSERT INTO public.tenants (tenant_id, name, tax_id, status, external_org_id, created_by_user_id)
            VALUES (:id, :name, :tax_id, :status, :external_org_id, :actor)
        """
    else:
        statement = """
            UPDATE public.tenants
            SET name = :name, tax_id = :tax_id, status = :status, external_org_id = :external_org_id
            WHERE tenant_id = :id
        """
    parameters = {**values, "id": tenant_id}
    if action == "tenant_created":
        parameters["actor"] = principal.principal_id
    session.execute(text(statement), parameters)
    record_audit_log(
        session, action=action, resource_type="tenant", resource_id=tenant_id,
        actor_user_id=principal.principal_id, tenant_id=tenant_id, metadata=values,
    )
    session.commit()
    return {"tenant_id": tenant_id, **values}


def _tenant_organization(session: Session, tenant_id: str) -> str:
    organization = session.execute(
        text("SELECT external_org_id FROM public.tenants WHERE tenant_id = :id"), {"id": tenant_id}
    ).scalar_one_or_none()
    if not organization:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="El espacio no está vinculado a una organización de KronIAM."
        )
    return str(organization)


def workspace_directory(
    session: Session, principal: PrincipalContext, settings: Settings, tenant_id: str | None = None
) -> dict[str, Any]:
    """People of the KronIAM organization, with the local access of those who already have it."""
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)
    organization = _tenant_organization(session, tid)
    local = {
        row["external_sub"]: dict(row)
        for row in session.execute(
            text("""
                SELECT wp.external_sub, tm.membership_id, tm.role, tm.status AS membership_status
                FROM public.tenant_memberships tm
                JOIN public.workspace_principals wp ON wp.principal_id = tm.user_id
                WHERE tm.tenant_id = :tenant AND wp.external_issuer = :issuer
            """),
            {"tenant": tid, "issuer": settings.kroniam_issuer.strip()},
        ).mappings().all()
    }
    session.commit()
    empty = {"membership_id": None, "role": None, "membership_status": None}
    return {
        "tenant_id": tid,
        "members": [
            {**empty, **local.get(person["external_sub"], {}), **person}
            for person in kroniam.organization_members(settings, organization)
        ],
    }


def add_member_from_directory(
    session: Session,
    principal: PrincipalContext,
    settings: Settings,
    *,
    tenant_id: str | None,
    external_sub: str,
    role: str,
    area_id: str | None = None,
) -> dict[str, Any]:
    """Grants access before the first sign-in. The subject must belong to the tenant's organization."""
    tid = _resolve_tenant(principal, tenant_id)
    _require_tenant_admin(principal, tid)
    _choice(role, ROLES, "rol")
    _require_area(session, tid, area_id)
    organization = _tenant_organization(session, tid)
    session.commit()
    person = next(
        (item for item in kroniam.organization_members(settings, organization) if item["external_sub"] == external_sub),
        None,
    )
    if person is None:
        raise _not_found("La persona no pertenece a la organización de KronIAM.")
    principal_id = session.execute(
        text("""
            INSERT INTO public.workspace_principals AS wp
                (principal_id, external_issuer, external_sub, email, display_name)
            VALUES (:id, :issuer, :sub, :email, :name)
            ON CONFLICT (external_issuer, external_sub)
            WHERE external_issuer IS NOT NULL AND external_sub IS NOT NULL
            DO UPDATE SET email = EXCLUDED.email, display_name = EXCLUDED.display_name
            RETURNING principal_id
        """),
        {
            "id": str(uuid4()), "issuer": settings.kroniam_issuer.strip(), "sub": external_sub,
            "email": person["email"], "name": person["display_name"],
        },
    ).scalar_one()
    membership_id = session.execute(
        text("""
            INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status, area_id, created_by_user_id)
            VALUES (:tenant, :user, :role, 'ACTIVE', :area, :actor)
            ON CONFLICT (tenant_id, user_id) DO NOTHING RETURNING membership_id
        """),
        {"tenant": tid, "user": principal_id, "role": role, "area": area_id or None, "actor": principal.principal_id},
    ).scalar_one_or_none()
    if membership_id is None:
        session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="La persona ya tiene un acceso en este espacio.")
    record_audit_log(
        session, action="tenant_membership_created", resource_type="tenant_membership", resource_id=membership_id,
        actor_user_id=principal.principal_id, target_user_id=principal_id, tenant_id=tid, metadata={"role": role},
    )
    session.commit()
    return _member(session, principal, tid, membership_id)


def update_principal(
    session: Session, principal: PrincipalContext, principal_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    _require_platform_admin(principal)
    if principal_id == principal.principal_id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="No puedes cambiar tu propia cuenta.")
    row = session.execute(
        text("""
            SELECT principal_id, email, display_name, status, is_platform_admin
            FROM public.workspace_principals WHERE principal_id = :id AND status <> 'DELETED' FOR UPDATE
        """),
        {"id": principal_id},
    ).mappings().first()
    if row is None:
        raise _not_found("Persona no encontrada.")
    values = {key: changes.get(key, row[key]) for key in ("status", "is_platform_admin")}
    _choice(values["status"], frozenset({"ACTIVE", "SUSPENDED"}), "estado")
    session.execute(
        text("""
            UPDATE public.workspace_principals SET status = :status, is_platform_admin = :is_platform_admin
            WHERE principal_id = :id
        """),
        {**values, "id": principal_id},
    )
    record_audit_log(
        session, action="principal_updated", resource_type="principal", resource_id=principal_id,
        actor_user_id=principal.principal_id, target_user_id=principal_id, metadata=values,
    )
    session.commit()
    return {**dict(row), **values}
