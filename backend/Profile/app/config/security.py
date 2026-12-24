from dataclasses import dataclass

from fastapi import Depends

from app.config.identity import require_authenticated_user as current_identity


@dataclass(frozen=True)
class ProfileUser:
    user_id: str
    groups: tuple[str, ...]
    permissions: tuple[str, ...]


def require_authenticated_user(identity: dict = Depends(current_identity)) -> ProfileUser:
    return ProfileUser(identity["user_id"], tuple(identity["roles"]), tuple(identity["active_permissions"]))
