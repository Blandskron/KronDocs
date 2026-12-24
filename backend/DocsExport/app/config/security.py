from dataclasses import dataclass

from fastapi import Depends

from app.config.identity import require_authenticated_user as current_identity


@dataclass(frozen=True)
class ExportUser:
    user_id: str
    tenant_id: str | None = None


def require_authenticated_user(identity: dict = Depends(current_identity)) -> ExportUser:
    return ExportUser(identity["user_id"], identity["active_tenant_id"])
