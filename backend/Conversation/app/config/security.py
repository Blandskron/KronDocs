from app.config.identity import require_authenticated_user

__all__ = ["require_authenticated_user"]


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


def is_admin_user(user: dict) -> bool:
    return is_superadmin_user(user) or bool(tenant_ids_for_role(user, "TENANT_ADMIN"))


def user_groups(user: dict) -> list[str]:
    return list(user.get("groups") or [])
