from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext, get_current_principal, get_db_session
from app.config.settings import Settings, get_settings
from app.domain.identity import current_profile
from app.domain.workspace_governance import (
    add_member_from_directory,
    assign_user_to_group,
    create_tenant_area,
    create_tenant_group,
    delete_membership,
    delete_tenant_area,
    delete_tenant_group,
    list_tenant_areas,
    list_tenant_groups,
    list_tenants,
    list_user_groups,
    list_workspace_members,
    remove_user_from_group,
    save_tenant,
    update_membership,
    update_principal,
    update_tenant_area,
    update_tenant_group,
    workspace_directory,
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


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class _Changes(BaseModel):
    """Partial update: only the fields that were sent are applied; `null` clears the optional ones."""

    model_config = ConfigDict(extra="forbid")

    def applied(self, *nullable: str) -> dict[str, Any]:
        changes = self.model_dump(exclude_unset=True)
        return {key: value for key, value in changes.items() if value is not None or key in nullable}


class UpdateAreaRequest(_Changes):
    name: Name | None = None
    parent_area_id: str | None = None


class UpdateGroupRequest(_Changes):
    name: Name | None = None
    description: str | None = Field(default=None, max_length=512)
    permissions: list[str] | None = None


class CreateTenantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    tax_id: str | None = Field(default=None, max_length=64)
    status: str = "ACTIVE"
    external_org_id: str | None = Field(default=None, max_length=128)


class UpdateTenantRequest(_Changes):
    name: Name | None = None
    tax_id: str | None = Field(default=None, max_length=64)
    status: str | None = None
    external_org_id: str | None = Field(default=None, max_length=128)


class AddMemberRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tenant_id: str | None = None
    external_sub: str = Field(min_length=1, max_length=255)
    role: str = "USER"
    area_id: str | None = None


class UpdateMembershipRequest(_Changes):
    role: str | None = None
    status: str | None = None
    area_id: str | None = None


class UpdatePrincipalRequest(_Changes):
    status: str | None = None
    is_platform_admin: bool | None = None


Current = Annotated[PrincipalContext, Depends(get_current_principal)]
Db = Annotated[Session, Depends(get_db_session)]
Config = Annotated[Settings, Depends(get_settings)]


@router.get("/me/")
def api_current_profile(principal: Current, session: Db) -> dict:
    return current_profile(session, principal)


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


@router.patch("/areas/{area_id}/")
def api_update_area(area_id: str, payload: UpdateAreaRequest, principal: Current, session: Db) -> dict:
    return update_tenant_area(session, principal, area_id, payload.applied("parent_area_id"))


@router.patch("/groups/{group_id}/")
def api_update_group(group_id: str, payload: UpdateGroupRequest, principal: Current, session: Db) -> dict:
    return update_tenant_group(session, principal, group_id, payload.applied("description"))


@router.delete("/groups/{group_id}/", status_code=status.HTTP_204_NO_CONTENT)
def api_delete_group(group_id: str, principal: Current, session: Db) -> None:
    delete_tenant_group(session, principal, group_id)


@router.get("/user-groups/")
def api_list_user_groups(principal: Current, session: Db, tenant_id: str | None = None) -> list[dict]:
    return list_user_groups(session, principal, tenant_id)


@router.delete("/user-groups/{user_group_id}/", status_code=status.HTTP_204_NO_CONTENT)
def api_remove_user_group(user_group_id: str, principal: Current, session: Db) -> None:
    remove_user_from_group(session, principal, user_group_id)


@router.get("/tenants/")
def api_list_tenants(principal: Current, session: Db) -> list[dict]:
    return list_tenants(session, principal)


@router.post("/tenants/", status_code=status.HTTP_201_CREATED)
def api_create_tenant(payload: CreateTenantRequest, principal: Current, session: Db) -> dict:
    return save_tenant(session, principal, payload.model_dump())


@router.patch("/tenants/{tenant_id}/")
def api_update_tenant(tenant_id: str, payload: UpdateTenantRequest, principal: Current, session: Db) -> dict:
    return save_tenant(session, principal, payload.applied("tax_id", "external_org_id"), tenant_id)


@router.get("/members/")
def api_list_members(principal: Current, session: Db, tenant_id: str | None = None) -> list[dict]:
    return list_workspace_members(session, principal, tenant_id)


@router.post("/members/", status_code=status.HTTP_201_CREATED)
def api_add_member(payload: AddMemberRequest, principal: Current, session: Db, settings: Config) -> dict:
    return add_member_from_directory(session, principal, settings, **payload.model_dump())


@router.patch("/members/{membership_id}/")
def api_update_member(membership_id: str, payload: UpdateMembershipRequest, principal: Current, session: Db) -> dict:
    return update_membership(session, principal, membership_id, payload.applied("area_id"))


@router.delete("/members/{membership_id}/", status_code=status.HTTP_204_NO_CONTENT)
def api_delete_member(membership_id: str, principal: Current, session: Db) -> None:
    delete_membership(session, principal, membership_id)


@router.patch("/principals/{principal_id}/")
def api_update_principal(principal_id: str, payload: UpdatePrincipalRequest, principal: Current, session: Db) -> dict:
    return update_principal(session, principal, principal_id, payload.applied())


@router.get("/directory/")
def api_workspace_directory(
    principal: Current, session: Db, settings: Config, tenant_id: str | None = None
) -> dict:
    return workspace_directory(session, principal, settings, tenant_id)
