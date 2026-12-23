import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";

export interface WorkspaceMember {
  membership_id?: string;
  tenant_id: string;
  principal_id: string;
  external_sub?: string;
  area_id?: string | null;
  role: string;
  status: string;
  email: string;
  display_name: string;
  principal_status?: string;
  source?: "local" | "kroniam";
}

export interface WorkspaceDirectoryResponse {
  tenant_id: string;
  source: "local" | "kroniam";
  members: WorkspaceMember[];
}

export async function listWorkspaceDirectory(
  workspaceClient: MaybeClient,
  { tenantId, signal }: { tenantId?: string; signal?: AbortSignal } = {},
): Promise<WorkspaceDirectoryResponse> {
  const query = tenantId ? `?tenant_id=${encodeURIComponent(tenantId)}` : "";
  const raw = await requireClient(workspaceClient)<WorkspaceDirectoryResponse>(
    `/api/workspace/directory/${query}`,
    {
      method: "GET",
      ...(signal ? { signal } : {}),
    },
  );
  return {
    tenant_id: raw?.tenant_id || tenantId || "",
    source: raw?.source === "kroniam" ? "kroniam" : "local",
    members: Array.isArray(raw?.members) ? raw.members : [],
  };
}
