from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext, get_current_principal, get_db_session
from app.domain.audit import list_audit_logs

router = APIRouter()


def _parse_int(raw: str | None, default: int) -> int:
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw)
    except ValueError:
        return default


@router.get("/audit-logs/")
def get_audit_logs(
    response: Response,
    action: str = Query(default=""),
    resource_type: str = Query(default=""),
    order: Literal["asc", "desc"] = Query(default="desc"),
    limit: str | None = Query(default=None),
    offset: str | None = Query(default=None),
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    parsed_limit = _parse_int(limit, 25)
    parsed_offset = _parse_int(offset, 0)
    return list_audit_logs(
        session,
        principal,
        action_filter=action,
        resource_type_filter=resource_type,
        oldest_first=order == "asc",
        limit=parsed_limit,
        offset=parsed_offset,
    )
