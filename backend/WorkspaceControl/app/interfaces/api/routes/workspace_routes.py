from typing import Any

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext, get_current_principal, get_db_session
from app.config.settings import Settings, get_settings
from app.domain.kroniam_directory import fetch_kroniam_organization_members, sync_organization_tenant
from app.domain.workspace_governance import (
    assign_user_to_group,
    create_tenant_area,
    create_tenant_group,
    delete_tenant_area,
    list_tenant_areas,
    list_tenant_groups,
    list_workspace_members,
)

router = APIRouter(prefix="/workspace")


class CreateAreaRequest(BaseModel):
    tenant_id: str | None = None
    name: str = Field(min_length=1, max_length=128)
    parent_area_id: str | None = None
    metadata: dict[str, Any] | None = None


class CreateGroupRequest(BaseModel):
    tenant_id: str | None = None
    name: str = Field(min_length=1, max_length=128)
    description: str | None = Field(default=None, max_length=512)
    permissions: list[str] = Field(default_factory=list)


class AssignUserGroupRequest(BaseModel):
    tenant_id: str | None = None
    user_id: str = Field(min_length=1, max_length=128)
    group_id: str = Field(min_length=1, max_length=128)


class SyncOrganizationRequest(BaseModel):
    external_org_id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=128)


@router.get("/areas/")
def api_list_areas(
    response: Response,
    tenant_id: str | None = Query(default=None),
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> list[dict]:
    response.headers["Cache-Control"] = "no-store"
    return list_tenant_areas(session, principal, tenant_id)


@router.post("/areas/", status_code=status.HTTP_201_CREATED)
def api_create_area(
    payload: CreateAreaRequest,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return create_tenant_area(
        session,
        principal,
        tenant_id=payload.tenant_id,
        name=payload.name,
        parent_area_id=payload.parent_area_id,
        metadata=payload.metadata,
    )


@router.delete("/areas/{area_id}/", status_code=status.HTTP_204_NO_CONTENT)
def api_delete_area(
    area_id: str,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> Response:
    delete_tenant_area(session, principal, area_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Cache-Control": "no-store"})


@router.get("/groups/")
def api_list_groups(
    response: Response,
    tenant_id: str | None = Query(default=None),
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> list[dict]:
    response.headers["Cache-Control"] = "no-store"
    return list_tenant_groups(session, principal, tenant_id)


@router.post("/groups/", status_code=status.HTTP_201_CREATED)
def api_create_group(
    payload: CreateGroupRequest,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return create_tenant_group(
        session,
        principal,
        tenant_id=payload.tenant_id,
        name=payload.name,
        description=payload.description,
        permissions=payload.permissions,
    )


@router.post("/user-groups/", status_code=status.HTTP_201_CREATED)
def api_assign_user_group(
    payload: AssignUserGroupRequest,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return assign_user_to_group(
        session,
        principal,
        tenant_id=payload.tenant_id,
        user_id=payload.user_id,
        group_id=payload.group_id,
    )


@router.get("/members/")
def api_list_members(
    response: Response,
    tenant_id: str | None = Query(default=None),
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> list[dict]:
    response.headers["Cache-Control"] = "no-store"
    return list_workspace_members(session, principal, tenant_id)


@router.post("/organizations/sync/")
def api_sync_organization(
    payload: SyncOrganizationRequest,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return sync_organization_tenant(
        session,
        principal,
        external_org_id=payload.external_org_id,
        name=payload.name,
    )


@router.get("/directory/")
def api_workspace_directory(
    response: Response,
    tenant_id: str | None = Query(default=None),
    principal: PrincipalContext = Depends(get_current_principal),
    settings: Settings = Depends(get_settings),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    local_members = list_workspace_members(session, principal, tenant_id)
    resolved_tid = (tenant_id or principal.active_tenant_id or "").strip()

    if settings.auth_provider == "kroniam" and resolved_tid:
        row = session.execute(
            text("SELECT external_org_id FROM public.tenants WHERE tenant_id = :tid"),
            {"tid": resolved_tid},
        ).first()
        external_org_id = str(row[0]).strip() if row and row[0] else ""
        if external_org_id:
            remote = fetch_kroniam_organization_members(settings, external_org_id)
            members = [
                {
                    "tenant_id": resolved_tid,
                    "principal_id": m["external_sub"],
                    "external_sub": m["external_sub"],
                    "role": m["roles"][0] if m["roles"] else "USER",
                    "status": m["status"],
                    "email": m["email"],
                    "display_name": m["display_name"],
                    "source": "kroniam",
                }
                for m in remote
            ]
            return {"tenant_id": resolved_tid, "source": "kroniam", "members": members}

    return {
        "tenant_id": resolved_tid,
        "source": "local",
        "members": [{**m, "source": "local"} for m in local_members],
    }
