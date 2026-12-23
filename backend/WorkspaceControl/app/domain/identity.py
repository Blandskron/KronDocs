"""Profile of the authenticated person: the contract every KronDocs service authorizes with."""

from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext

TENANT_ROLE_PERMISSIONS = {
    "TENANT_ADMIN": (
        "tenant.manage",
        "tenant.users.create",
        "tenant.users.assign_area",
        "tenant.areas.manage",
        "manage_ai_settings",
        "documents.upload",
        "documents.view_all_tenant",
        "documents.download_assigned",
        "documents.assign",
        "documents.accept",
        "documents.reject",
        "documents.sign",
        "documents.delete",
        "documents.export",
    ),
    "LEADER": (
        "documents.upload",
        "documents.view_managed",
        "documents.download_assigned",
        "documents.assign",
        "documents.accept",
        "documents.reject",
        "documents.sign",
        "documents.export",
    ),
    "USER": (
        "documents.upload",
        "documents.view_assigned",
        "documents.download_assigned",
        "documents.accept",
        "documents.reject",
        "documents.sign",
    ),
}


def current_profile(session: Session, principal: PrincipalContext) -> dict[str, Any]:
    tenant = None
    if principal.active_tenant_id:
        tenant = session.execute(
            text("""
                SELECT t.name AS tenant_name, tm.membership_id, a.area_id, a.name AS area_name
                FROM public.tenants t
                LEFT JOIN public.tenant_memberships tm
                    ON tm.tenant_id = t.tenant_id AND tm.user_id = :principal AND tm.status = 'ACTIVE'
                LEFT JOIN public.tenant_areas a ON a.area_id = tm.area_id AND a.tenant_id = t.tenant_id
                WHERE t.tenant_id = :tenant
            """),
            {"tenant": principal.active_tenant_id, "principal": principal.principal_id},
        ).mappings().first()

    memberships: list[dict[str, Any]] = []
    if principal.memberships and tenant is not None and tenant["membership_id"]:
        groups = session.execute(
            text("""
                SELECT g.group_id, g.name,
                       COALESCE(array_agg(p.permission_code) FILTER (WHERE p.permission_code IS NOT NULL), '{}') AS codes
                FROM public.tenant_user_groups ug
                JOIN public.tenant_groups g ON g.group_id = ug.group_id AND g.tenant_id = ug.tenant_id
                LEFT JOIN public.tenant_group_permissions p ON p.group_id = g.group_id
                WHERE ug.tenant_id = :tenant AND ug.user_id = :principal
                GROUP BY g.group_id, g.name ORDER BY g.name
            """),
            {"tenant": principal.active_tenant_id, "principal": principal.principal_id},
        ).mappings().all()
        role = principal.memberships[0].role
        permissions = set(TENANT_ROLE_PERMISSIONS.get(role, ()))
        for group in groups:
            permissions.update(group["codes"])
        memberships.append({
            "membership_id": tenant["membership_id"],
            "tenant_id": principal.active_tenant_id,
            "tenant_name": tenant["tenant_name"],
            "area_id": tenant["area_id"],
            "area_name": tenant["area_name"],
            "role": role,
            "groups": [group["name"] for group in groups],
            "group_ids": [group["group_id"] for group in groups],
            "permissions": sorted(permissions),
        })

    active = memberships[0] if memberships else None
    display_name = principal.display_name or principal.email or principal.principal_id
    first_name, _, last_name = principal.display_name.partition(" ")
    return {
        "id": principal.principal_id,
        "username": principal.email or principal.principal_id,
        "email": principal.email,
        "first_name": first_name,
        "last_name": last_name,
        "display_name": display_name,
        "is_staff": principal.is_platform_admin,
        "is_superuser": principal.is_platform_admin,
        "is_superadmin": principal.is_platform_admin,
        # Tenant groups grant permissions; they never share documents, so they stay inside the membership.
        "groups": [],
        "permissions": [],
        "tenant_memberships": memberships,
        "active_tenant_id": principal.active_tenant_id,
        "active_area_id": active["area_id"] if active else None,
        "active_role": active["role"] if active else principal.active_role,
        "active_permissions": active["permissions"] if active else ["*"],
        "roles": ["SUPERADMIN"] if principal.is_platform_admin else [active["role"]] if active else [],
    }
