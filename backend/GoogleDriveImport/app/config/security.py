from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.identity import bearer_scheme, require_authenticated_user as current_identity


@dataclass(frozen=True)
class DriveUser:
    user_id: str
    tenant_id: str | None = None


def require_authenticated_user(request: Request, identity: dict = Depends(current_identity)) -> DriveUser:
    user = DriveUser(identity["user_id"], identity["active_tenant_id"])
    # Finish this transaction before provider calls; never hold identity locks over network I/O.
    with request.app.state.database.session() as session:
        check_identity(session, user)
    return user


def check_identity(session: Session, user: DriveUser):
    """Repeated before every state change: a long import must stop when the person loses access."""
    try:
        if not session.scalar(text("SELECT public.drive_principal_is_active(:principal_id)"),
                              {"principal_id": user.user_id}):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token.",
                                headers={"WWW-Authenticate": "Bearer"})
        if not session.scalar(text("SELECT public.drive_principal_access_is_allowed(:principal_id,:tenant)"),
                              {"principal_id": user.user_id, "tenant": user.tenant_id}):
            raise HTTPException(status_code=403, detail="Google Drive permission required for the active tenant.")
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Drive identity verification is unavailable.") from None


def owner_user_id(user: DriveUser) -> str:
    return user.user_id


def bearer_token(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication token required.")
    return credentials.credentials
