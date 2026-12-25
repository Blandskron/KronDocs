from app.config.identity import require_authenticated_user

__all__ = ["require_authenticated_user"]


def user_id(user: dict) -> str:
    return str(user["user_id"])


def is_superadmin_user(user: dict) -> bool:
    return bool(user.get("is_superadmin") or user.get("is_superuser") or "SUPERADMIN" in (user.get("roles") or []))


def tenant_memberships(user: dict) -> list[dict]:
    return list(user.get("tenant_memberships") or [])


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


def is_admin_user(user: dict) -> bool:
    return is_superadmin_user(user) or is_tenant_admin(user)


def active_area_id(user: dict) -> str | None:
    """Area of the caller's membership in the active tenant; an inconsistent profile grants none."""
    tenant_id, area_id = user.get("active_tenant_id"), user.get("active_area_id")
    if tenant_id and area_id and any(
        membership.get("tenant_id") == tenant_id and membership.get("area_id") == area_id
        for membership in tenant_memberships(user)
    ):
        return str(area_id)
    return None


def user_groups(user: dict) -> list[str]:
    return list(user.get("groups") or [])
