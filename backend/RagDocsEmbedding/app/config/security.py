from fastapi import Depends, HTTPException, status

from app.config.identity import require_authenticated_user
from app.domain.documents import Document


def user_id(user: dict) -> str:
    return str(user["user_id"])


def is_superadmin_user(user: dict) -> bool:
    return bool(user.get("is_superadmin") or user.get("is_superuser") or "SUPERADMIN" in (user.get("roles") or []))


def tenant_memberships(user: dict) -> list[dict]:
    return list(user.get("tenant_memberships") or [])


def active_tenant_id(user: dict) -> str | None:
    value = user.get("active_tenant_id")
    return str(value) if value else None


def active_area_id(user: dict) -> str | None:
    value = user.get("active_area_id")
    return str(value) if value else None


def tenant_ids_for_role(user: dict, *roles: str) -> list[str]:
    wanted = {role.upper() for role in roles}
    return [
        str(membership.get("tenant_id"))
        for membership in tenant_memberships(user)
        if str(membership.get("role") or "").upper() in wanted and membership.get("tenant_id")
    ]


def is_tenant_admin(user: dict, tenant_id: str | None = None) -> bool:
    if is_superadmin_user(user):
        return True
    tenant_ids = tenant_ids_for_role(user, "TENANT_ADMIN")
    return bool(tenant_id in tenant_ids if tenant_id else tenant_ids)


def user_groups(user: dict) -> list[str]:
    return list(user.get("groups") or [])


def build_document_access_metadata(user: dict) -> dict:
    return {
        "tenant_id": active_tenant_id(user),
        "owner_user_id": user_id(user),
        "owner_username": user.get("username") or "",
        "owner_email": user.get("email") or "",
        "owner_area_id": active_area_id(user),
        "owner_groups": user_groups(user),
        "visibility": "group" if user_groups(user) else "private",
    }


def has_active_permission(user: dict, permission: str) -> bool:
    permissions = user.get("active_permissions") or []
    return "*" in permissions or permission in permissions


def require_upload_user(user: dict = Depends(require_authenticated_user)) -> dict:
    tenant_id = active_tenant_id(user)
    if not (
        is_superadmin_user(user)
        or (tenant_id and is_tenant_admin(user, tenant_id))
        or has_active_permission(user, "upload_documents")
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Document upload permission required.")
    return user


def require_local_sync_user(user: dict = Depends(require_authenticated_user)) -> dict:
    """Reading a server folder is an operator task: superadmin or admin of the active tenant."""
    tenant_id = active_tenant_id(user)
    if not (is_superadmin_user(user) or (tenant_id and is_tenant_admin(user, tenant_id))):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tenant administration required.")
    return user


def can_manage_document(user: dict, document: Document) -> bool:
    metadata = document.metadata or {}
    tenant_id = str(document.tenant_id or metadata.get("tenant_id") or "")
    owner_id = str(document.owner_user_id or metadata.get("owner_user_id") or "")
    if tenant_id != (active_tenant_id(user) or ""):
        return False
    return bool(
        is_superadmin_user(user)
        or user_id(user) == owner_id
        or (tenant_id and is_tenant_admin(user, tenant_id))
        or (tenant_id and has_active_permission(user, "manage_documents"))
    )


def can_access_document(user: dict, document: Document) -> bool:
    if can_manage_document(user, document):
        return True
    metadata = document.metadata or {}
    tenant_id = str(document.tenant_id or metadata.get("tenant_id") or "")
    if not tenant_id or not any(str(membership.get("tenant_id")) == tenant_id for membership in tenant_memberships(user)):
        return False
    groups = metadata.get("owner_groups")
    return isinstance(groups, list) and any(group in user_groups(user) for group in groups)
