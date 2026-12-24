interface GroupForm {
  name: string;
  description?: string;
  permissions?: string[];
}
import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";
interface TenantDto {
  tenant_id?: string;
  id?: string;
  name?: string;
  tax_id?: string;
  status?: string;
  metadata?: Record<string, unknown>;
}
interface AreaDto {
  area_id?: string;
  id?: string;
  tenant_id?: string;
  name?: string;
  parent_area_id?: string;
}
interface MembershipDto {
  membership_id?: string;
  id?: string;
  tenant_id?: string;
  tenant_name?: string;
  principal_id?: string;
  email?: string;
  display_name?: string;
  area_id?: string;
  area_name?: string;
  role?: string;
  status?: string;
  permissions?: string[];
}
interface TenantGroupDto {
  group_id?: string;
  id?: string;
  tenant_id?: string;
  name?: string;
  description?: string;
  is_system?: boolean;
  permission_codes?: string[];
  permissions?: string[];
}
interface TenantUserGroupDto {
  user_group_id?: string;
  tenant_id?: string;
  user_id?: string;
  group_id?: string;
  group_name?: string;
}
const TENANT_PERMISSION_OPTIONS = [
  "view_documents",
  "upload_documents",
  "download_documents",
  "assign_documents",
  "approve_documents",
  "reject_documents",
  "sign_documents",
  "manage_documents",
  "manage_users",
  "manage_areas",
  "manage_groups",
  "use_chat",
  "use_google_drive",
  "use_sharepoint",
  "view_audit_logs",
];

export { TENANT_PERMISSION_OPTIONS };

function scoped(path: string, tenantId?: string) {
  return tenantId ? `${path}?tenant_id=${encodeURIComponent(tenantId)}` : path;
}

function asArray<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (
    typeof payload === "object" &&
    payload !== null &&
    "results" in payload &&
    Array.isArray(payload.results)
  )
    return payload.results as T[];
  return [];
}

export function normalizeTenant(tenant: TenantDto = {}) {
  return {
    tenantId: tenant.tenant_id || tenant.id || "",
    name: tenant.name || "",
    taxId: tenant.tax_id || "",
    status: tenant.status || "ACTIVE",
    metadata: tenant.metadata || {},
  };
}

export function normalizeArea(area: AreaDto = {}) {
  return {
    areaId: area.area_id || area.id || "",
    tenantId: area.tenant_id || "",
    name: area.name || "",
    parentAreaId: area.parent_area_id || "",
  };
}

export function normalizeMembership(membership: MembershipDto = {}) {
  return {
    membershipId: membership.membership_id || membership.id || "",
    tenantId: membership.tenant_id || "",
    tenantName: membership.tenant_name || "",
    userId: membership.principal_id || "",
    email: membership.email || "",
    displayName: membership.display_name || membership.email || "",
    areaId: membership.area_id || "",
    areaName: membership.area_name || "",
    role: membership.role || "USER",
    status: membership.status || "ACTIVE",
    permissions: membership.permissions || [],
  };
}

export function normalizeTenantGroup(group: TenantGroupDto = {}) {
  return {
    groupId: group.group_id || group.id || "",
    tenantId: group.tenant_id || "",
    name: group.name || "",
    description: group.description || "",
    isSystem: Boolean(group.is_system),
    permissions: group.permission_codes || group.permissions || [],
  };
}

export function normalizeTenantUserGroup(row: TenantUserGroupDto = {}) {
  return {
    assignmentId: row.user_group_id,
    tenantId: row.tenant_id || "",
    userId: String(row.user_id || ""),
    groupId: row.group_id || "",
    groupName: row.group_name || "",
  };
}

export function listTenants(apiClient: MaybeClient) {
  return requireClient(apiClient)("/api/workspace/tenants/", {
    method: "GET",
  }).then((payload) => asArray<TenantDto>(payload).map(normalizeTenant));
}

export function createTenant(
  apiClient: MaybeClient,
  form: { name: string; taxId?: string; status?: string },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeTenant>[0]>(
    "/api/workspace/tenants/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        tax_id: form.taxId || null,
        status: form.status || "ACTIVE",
      }),
    },
  ).then(normalizeTenant);
}

export function listTenantAreas(apiClient: MaybeClient, tenantId?: string) {
  return requireClient(apiClient)(scoped("/api/workspace/areas/", tenantId), {
    method: "GET",
  }).then((payload) => asArray<AreaDto>(payload).map(normalizeArea));
}

export function createTenantArea(
  apiClient: MaybeClient,
  form: { tenantId: string; name: string; parentAreaId?: string },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeArea>[0]>(
    "/api/workspace/areas/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: form.tenantId,
        name: form.name,
        parent_area_id: form.parentAreaId || null,
      }),
    },
  ).then(normalizeArea);
}

export function listTenantMemberships(
  apiClient: MaybeClient,
  tenantId?: string,
) {
  return requireClient(apiClient)(scoped("/api/workspace/members/", tenantId), {
    method: "GET",
  }).then((payload) =>
    asArray<MembershipDto>(payload).map(normalizeMembership),
  );
}

export function updateTenantMembership(
  apiClient: MaybeClient,
  membershipId: string,
  form: { areaId?: string; role: string; status: string },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeMembership>[0]>(
    `/api/workspace/members/${membershipId}/`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        area_id: form.areaId || null,
        role: form.role,
        status: form.status,
      }),
    },
  ).then(normalizeMembership);
}

export function listTenantGroups(apiClient: MaybeClient, tenantId?: string) {
  return requireClient(apiClient)(scoped("/api/workspace/groups/", tenantId), {
    method: "GET",
  }).then((payload) =>
    asArray<TenantGroupDto>(payload).map(normalizeTenantGroup),
  );
}

export function createTenantGroup(
  apiClient: MaybeClient,
  form: GroupForm & { tenantId: string },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeTenantGroup>[0]>(
    "/api/workspace/groups/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: form.tenantId,
        name: form.name,
        description: form.description || "",
        permissions: form.permissions || [],
      }),
    },
  ).then(normalizeTenantGroup);
}

export function updateTenantGroup(
  apiClient: MaybeClient,
  groupId: string,
  form: GroupForm,
) {
  return requireClient(apiClient)<Parameters<typeof normalizeTenantGroup>[0]>(
    `/api/workspace/groups/${groupId}/`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        description: form.description || "",
        permissions: form.permissions || [],
      }),
    },
  ).then(normalizeTenantGroup);
}

export function assignTenantUserGroup(
  apiClient: MaybeClient,
  form: { tenantId: string; userId: string; groupId: string },
) {
  return requireClient(apiClient)<
    Parameters<typeof normalizeTenantUserGroup>[0]
  >("/api/workspace/user-groups/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tenant_id: form.tenantId,
      user_id: String(form.userId),
      group_id: form.groupId,
    }),
  }).then(normalizeTenantUserGroup);
}

export function listTenantUserGroups(
  apiClient: MaybeClient,
  tenantId?: string,
) {
  return requireClient(apiClient)(
    scoped("/api/workspace/user-groups/", tenantId),
    {
      method: "GET",
    },
  ).then((payload) =>
    asArray<TenantUserGroupDto>(payload).map(normalizeTenantUserGroup),
  );
}

export function removeTenantUserGroup(
  apiClient: MaybeClient,
  assignmentId: string,
) {
  return requireClient(apiClient)(
    `/api/workspace/user-groups/${assignmentId}/`,
    { method: "DELETE" },
  );
}

export interface DirectoryPerson {
  externalSub: string;
  displayName: string;
  email: string;
  membershipId: string;
}

export function listDirectory(
  apiClient: MaybeClient,
  tenantId?: string,
): Promise<DirectoryPerson[]> {
  return requireClient(apiClient)<{
    members?: {
      external_sub: string;
      display_name?: string;
      email?: string;
      membership_id?: string | null;
    }[];
  }>(scoped("/api/workspace/directory/", tenantId), { method: "GET" }).then(
    (payload) =>
      (payload.members || []).map((person) => ({
        externalSub: person.external_sub,
        displayName: person.display_name || "",
        email: person.email || "",
        membershipId: person.membership_id || "",
      })),
  );
}

export function addTenantMember(
  apiClient: MaybeClient,
  form: {
    tenantId: string;
    externalSub: string;
    role: string;
    areaId?: string;
  },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeMembership>[0]>(
    "/api/workspace/members/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: form.tenantId,
        external_sub: form.externalSub,
        role: form.role,
        area_id: form.areaId || null,
      }),
    },
  ).then(normalizeMembership);
}
