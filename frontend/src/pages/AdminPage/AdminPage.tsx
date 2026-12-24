import {
  AdminPanel,
  CompactList,
} from "@/features/tenant-admin/ui/AdminPanel.tsx";
import {
  AddMemberPanel,
  MembersPanel,
  type MemberChanges,
} from "@/features/tenant-admin/ui/MembersPanel.tsx";
import { toError } from "@/shared/lib/errors.ts";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import {
  Building2,
  Check,
  CircleAlert,
  FolderTree,
  Hash,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { isTenantAdmin } from "@/entities/auth/model/auth.user";
import {
  addTenantMember,
  assignTenantUserGroup,
  createTenant,
  createTenantArea,
  createTenantGroup,
  listDirectory,
  listTenantAreas,
  listTenantGroups,
  listTenantMemberships,
  listTenants,
  listTenantUserGroups,
  TENANT_PERMISSION_OPTIONS,
  updateTenantGroup,
  updateTenantMembership,
} from "@/features/tenant-admin/api/tenant-admin.api";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import "./AdminPage.css";

const PERMISSION_LABELS: Record<string, string> = {
  view_documents: "Ver documentos",
  upload_documents: "Subir documentos",
  download_documents: "Descargar documentos",
  assign_documents: "Asignar documentos",
  approve_documents: "Aprobar documentos",
  reject_documents: "Rechazar documentos",
  sign_documents: "Firmar documentos",
  manage_documents: "Gestionar documentos",
  manage_users: "Gestionar usuarios",
  manage_areas: "Gestionar áreas",
  manage_groups: "Gestionar grupos",
  use_chat: "Usar chat IA",
  use_google_drive: "Conectar Google Drive",
  use_sharepoint: "Conectar SharePoint",
  view_audit_logs: "Ver auditoria",
};

export function AdminPage() {
  const { workspaceControlClient, currentUser } = useAuthContext();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [tenants, setTenants] = useState<
    Awaited<ReturnType<typeof listTenants>>
  >([]);
  const [people, setPeople] = useState<
    Awaited<ReturnType<typeof listDirectory>>
  >([]);
  const [directoryError, setDirectoryError] = useState("");
  const [areas, setAreas] = useState<
    Awaited<ReturnType<typeof listTenantAreas>>
  >([]);
  const [memberships, setMemberships] = useState<
    Awaited<ReturnType<typeof listTenantMemberships>>
  >([]);
  const [tenantGroups, setTenantGroups] = useState<
    Awaited<ReturnType<typeof listTenantGroups>>
  >([]);
  const [tenantUserGroups, setTenantUserGroups] = useState<
    Awaited<ReturnType<typeof listTenantUserGroups>>
  >([]);
  const fallbackTenant = useMemo(
    () =>
      currentUser?.activeTenant
        ? {
            tenantId: currentUser.activeTenantId || "",
            name:
              currentUser.activeTenant.tenant_name ||
              currentUser.activeTenant.name ||
              "Mi empresa",
            status: "ACTIVE",
          }
        : null,
    [currentUser?.activeTenant, currentUser?.activeTenantId],
  );
  const [selectedTenantId, setSelectedTenantId] = useState(
    currentUser?.activeTenantId || "",
  );
  const context = useRef({
    client: workspaceControlClient,
    tenant: selectedTenantId,
  });
  context.current = {
    client: workspaceControlClient,
    tenant: selectedTenantId,
  };
  const loads = useRef(0);
  const saveLane = useRef<object | null>(null);
  const mounted = useRef(false);
  const invalidateLoads = useCallback(() => {
    loads.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidateLoads();
    };
  }, [invalidateLoads]);
  const [tenantForm, setTenantForm] = useState({ name: "", taxId: "" });
  const [areaForm, setAreaForm] = useState({ name: "", parentAreaId: "" });
  const [groupForm, setGroupForm] = useState({
    groupId: "",
    name: "Usuarios",
    description: "",
    permissions: ["view_documents", "download_documents"],
  });
  const [assignGroupForm, setAssignGroupForm] = useState({
    userId: "",
    groupId: "",
  });
  useEffect(() => {
    setAreaForm({ name: "", parentAreaId: "" });
    setGroupForm({
      groupId: "",
      name: "Usuarios",
      description: "",
      permissions: ["view_documents", "download_documents"],
    });
    setAssignGroupForm({ userId: "", groupId: "" });
    setError("");
    setSuccess("");
  }, [workspaceControlClient, selectedTenantId]);

  const availableTenants = tenants.length
    ? tenants
    : fallbackTenant
      ? [fallbackTenant]
      : [];
  const selectedTenant =
    availableTenants.find((tenant) => tenant.tenantId === selectedTenantId) ||
    availableTenants[0];
  const isGlobalAdmin = Boolean(currentUser?.isSuperuser);
  const canManage = isTenantAdmin(currentUser);

  const membersById = useMemo(
    () => new Map(memberships.map((member) => [member.userId, member])),
    [memberships],
  );

  const loadData = useCallback(async () => {
    const request = ++loads.current;
    const current = () => mounted.current && request === loads.current;
    if (!canManage) return;
    setIsLoading(true);
    setError("");
    try {
      const loadedTenants = isGlobalAdmin
        ? await listTenants(workspaceControlClient)
        : [];
      if (!current()) return;
      setTenants(loadedTenants);
      const tenantId =
        selectedTenantId ||
        loadedTenants[0]?.tenantId ||
        fallbackTenant?.tenantId;
      if (!tenantId) return;
      if (tenantId !== selectedTenantId) {
        setSelectedTenantId(tenantId);
        return;
      }
      const [
        loadedAreas,
        loadedMemberships,
        loadedGroups,
        loadedUserGroups,
        directory,
      ] = await Promise.all([
        listTenantAreas(workspaceControlClient, tenantId),
        listTenantMemberships(workspaceControlClient, tenantId),
        listTenantGroups(workspaceControlClient, tenantId),
        listTenantUserGroups(workspaceControlClient, tenantId),
        // El directorio depende de un permiso de KronIAM; sin él, el resto sigue funcionando.
        listDirectory(workspaceControlClient, tenantId).then(
          (loaded) => ({ loaded, error: "" }),
          (caught) => ({ loaded: [], error: toError(caught).message }),
        ),
      ]);
      if (!current()) return;
      setAreas(loadedAreas);
      setMemberships(loadedMemberships);
      setTenantGroups(loadedGroups);
      setTenantUserGroups(loadedUserGroups);
      setPeople(directory.loaded);
      setDirectoryError(directory.error);
    } catch (caughtError) {
      const requestError = toError(caughtError);
      if (current() && requestError.name !== "AbortError")
        setError(
          requestError.message || "No se pudo cargar la administración.",
        );
    } finally {
      if (current()) setIsLoading(false);
    }
  }, [
    workspaceControlClient,
    canManage,
    fallbackTenant,
    isGlobalAdmin,
    selectedTenantId,
  ]);

  useEffect(() => {
    loadData();
    return invalidateLoads;
  }, [loadData, invalidateLoads]);

  async function runSave(
    action: (assertCurrent: () => void) => Promise<void>,
    message: string,
  ) {
    if (saveLane.current) return;
    const expected = context.current;
    const operation = {};
    saveLane.current = operation;
    const isCurrent = () =>
      mounted.current &&
      context.current.client === expected.client &&
      context.current.tenant === expected.tenant;
    const assertCurrent = () => {
      if (!isCurrent()) {
        throw new DOMException("El contexto cambió.", "AbortError");
      }
    };
    setIsSaving(true);
    setError("");
    setSuccess("");
    try {
      await action(assertCurrent);
      assertCurrent();
      setSuccess(message);
      await loadData();
    } catch (caughtError) {
      const requestError = toError(caughtError);
      if (isCurrent() && requestError.name !== "AbortError")
        setError(requestError.message || "No se pudo guardar el cambio.");
    } finally {
      if (saveLane.current === operation) {
        saveLane.current = null;
        if (mounted.current) setIsSaving(false);
      }
    }
  }

  async function handleCreateTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSave(async (assertCurrent) => {
      const tenant = await createTenant(workspaceControlClient, tenantForm);
      assertCurrent();
      setTenantForm({ name: "", taxId: "" });
      setSelectedTenantId(tenant.tenantId);
    }, "Empresa creada correctamente.");
  }

  async function handleCreateArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSave(async (assertCurrent) => {
      await createTenantArea(workspaceControlClient, {
        tenantId: selectedTenant.tenantId,
        name: areaForm.name,
        parentAreaId: areaForm.parentAreaId,
      });
      assertCurrent();
      setAreaForm({ name: "", parentAreaId: "" });
    }, "Área creada correctamente.");
  }

  function handleUpdateMember(
    member: (typeof memberships)[number],
    changes: MemberChanges,
  ) {
    void runSave(async () => {
      await updateTenantMembership(
        workspaceControlClient,
        member.membershipId,
        changes,
      );
    }, "Acceso actualizado.");
  }

  function handleAddMember(
    form: { externalSub: string; role: string; areaId: string },
    onDone: () => void,
  ) {
    void runSave(async (assertCurrent) => {
      await addTenantMember(workspaceControlClient, {
        ...form,
        tenantId: selectedTenant.tenantId,
      });
      assertCurrent();
      onDone();
    }, "Persona añadida a la empresa.");
  }

  async function handleSaveGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSave(async (assertCurrent) => {
      if (groupForm.groupId) {
        await updateTenantGroup(
          workspaceControlClient,
          groupForm.groupId,
          groupForm,
        );
      } else {
        await createTenantGroup(workspaceControlClient, {
          ...groupForm,
          tenantId: selectedTenant.tenantId,
        });
      }
      assertCurrent();
      setGroupForm({
        groupId: "",
        name: "Usuarios",
        description: "",
        permissions: ["view_documents", "download_documents"],
      });
    }, "Grupo y permisos guardados.");
  }

  async function handleAssignGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSave(async (assertCurrent) => {
      await assignTenantUserGroup(workspaceControlClient, {
        tenantId: selectedTenant.tenantId,
        userId: assignGroupForm.userId,
        groupId: assignGroupForm.groupId,
      });
      assertCurrent();
      setAssignGroupForm({ userId: "", groupId: "" });
    }, "Grupo asignado al usuario.");
  }

  function togglePermission(permission: string) {
    setGroupForm((current) => {
      const enabled = current.permissions.includes(permission);
      return {
        ...current,
        permissions: enabled
          ? current.permissions.filter((item) => item !== permission)
          : [...current.permissions, permission],
      };
    });
  }

  if (!canManage) {
    return null;
  }

  return (
    <main id="main-content" tabIndex={-1} className="admin-screen">
      <div className="admin-container">
        <PageHeader
          className="admin-page-header"
          eyebrow="KronDocs · Gobernanza"
          title="Administración"
          description="Gestiona empresas, miembros, áreas, grupos y permisos."
          icon={<Building2 size={20} />}
        />

        <section className="admin-content">
          {error && (
            <div className="admin-alert error" role="alert">
              <CircleAlert size={17} />
              {error}
            </div>
          )}
          {success && (
            <div className="admin-alert success" role="status">
              <Check size={17} />
              {success}
            </div>
          )}

          {isLoading ? (
            <div className="admin-loading">
              <Loader2 className="animate-spin" size={28} />
              Cargando administración...
            </div>
          ) : (
            <>
              <div className="admin-tenant-bar">
                <label>
                  Empresa activa
                  <Select
                    disabled={isSaving}
                    value={selectedTenant?.tenantId || ""}
                    onChange={(event) =>
                      setSelectedTenantId(event.target.value)
                    }
                  >
                    {availableTenants.map((tenant) => (
                      <option key={tenant.tenantId} value={tenant.tenantId}>
                        {tenant.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="admin-tenant-meta">
                  <strong>{selectedTenant?.name || "Sin empresa"}</strong>
                  <span>
                    {selectedTenant?.tenantId || "Crea o selecciona un tenant"}
                  </span>
                </div>
              </div>

              <div className="admin-grid">
                {isGlobalAdmin && (
                  <AdminPanel
                    icon={Building2}
                    title="Crear empresa"
                    subtitle="Alta global fuera del tenant activo."
                    featured
                  >
                    <form className="admin-form" onSubmit={handleCreateTenant}>
                      <label>
                        Nombre de empresa
                        <div className="admin-input-with-icon">
                          <Building2 size={16} />
                          <TextInput
                            value={tenantForm.name}
                            onChange={(event) =>
                              setTenantForm({
                                ...tenantForm,
                                name: event.target.value,
                              })
                            }
                            placeholder="Ej: Equipo Documental"
                            required
                          />
                        </div>
                      </label>
                      <label>
                        RUT / Tax ID
                        <div className="admin-input-with-icon">
                          <Hash size={16} />
                          <TextInput
                            value={tenantForm.taxId}
                            onChange={(event) =>
                              setTenantForm({
                                ...tenantForm,
                                taxId: event.target.value,
                              })
                            }
                            placeholder="Identificador tributario"
                          />
                        </div>
                      </label>
                      <div className="admin-form-actions">
                        <button
                          className="action-button-primary"
                          type="submit"
                          disabled={isSaving}
                        >
                          <Save size={15} /> Crear empresa
                        </button>
                      </div>
                    </form>
                  </AdminPanel>
                )}

                <MembersPanel
                  members={memberships}
                  areas={areas}
                  disabled={isSaving}
                  onUpdate={handleUpdateMember}
                />

                <AdminPanel
                  icon={FolderTree}
                  title="Áreas"
                  subtitle="Estructura interna de la empresa."
                >
                  <form className="admin-form" onSubmit={handleCreateArea}>
                    <label>
                      Nombre del área
                      <TextInput
                        value={areaForm.name}
                        onChange={(event) =>
                          setAreaForm({
                            ...areaForm,
                            name: event.target.value,
                          })
                        }
                        placeholder="Ej: Operaciones"
                        required
                      />
                    </label>
                    <label>
                      Área padre
                      <Select
                        value={areaForm.parentAreaId}
                        onChange={(event) =>
                          setAreaForm({
                            ...areaForm,
                            parentAreaId: event.target.value,
                          })
                        }
                      >
                        <option value="">Sin área padre</option>
                        {areas.map((area) => (
                          <option key={area.areaId} value={area.areaId}>
                            {area.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <div className="admin-form-actions">
                      <button
                        className="action-button-primary"
                        type="submit"
                        disabled={isSaving || !selectedTenant}
                      >
                        <Save size={15} /> Crear área
                      </button>
                    </div>
                  </form>
                  <CompactList
                    items={areas.map((area) => ({
                      id: area.areaId,
                      title: area.name,
                      detail: area.parentAreaId ? "Subárea" : "Área raíz",
                    }))}
                    empty="Sin áreas creadas."
                  />
                </AdminPanel>

                <AddMemberPanel
                  key={selectedTenant?.tenantId}
                  people={people}
                  directoryError={directoryError}
                  areas={areas}
                  disabled={isSaving || !selectedTenant}
                  onAdd={handleAddMember}
                />

                <AdminPanel
                  icon={ShieldCheck}
                  title="Grupos y permisos"
                  subtitle="Permisos finos gestionables por admin de empresa."
                >
                  <form className="admin-form" onSubmit={handleSaveGroup}>
                    <label>
                      Grupo
                      <Select
                        value={groupForm.groupId}
                        onChange={(event) => {
                          const group = tenantGroups.find(
                            (item) => item.groupId === event.target.value,
                          );
                          setGroupForm(
                            group
                              ? {
                                  groupId: group.groupId,
                                  name: group.name,
                                  description: group.description,
                                  permissions: group.permissions,
                                }
                              : {
                                  groupId: "",
                                  name: "",
                                  description: "",
                                  permissions: [],
                                },
                          );
                        }}
                      >
                        <option value="">Nuevo grupo</option>
                        {tenantGroups.map((group) => (
                          <option key={group.groupId} value={group.groupId}>
                            {group.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      Nombre del grupo
                      <TextInput
                        value={groupForm.name}
                        onChange={(event) =>
                          setGroupForm({
                            ...groupForm,
                            name: event.target.value,
                          })
                        }
                        placeholder="Nombre del grupo"
                        required
                      />
                    </label>
                    <label>
                      Descripción
                      <TextInput
                        value={groupForm.description}
                        onChange={(event) =>
                          setGroupForm({
                            ...groupForm,
                            description: event.target.value,
                          })
                        }
                        placeholder="Descripción"
                      />
                    </label>
                    <div
                      className="permission-picker"
                      aria-label="Permisos del grupo"
                    >
                      {TENANT_PERMISSION_OPTIONS.map((permission) => (
                        <button
                          key={permission}
                          className={
                            groupForm.permissions.includes(permission)
                              ? "active"
                              : ""
                          }
                          type="button"
                          onClick={() => togglePermission(permission)}
                        >
                          {groupForm.permissions.includes(permission) && (
                            <Check size={13} />
                          )}
                          {PERMISSION_LABELS[permission] || permission}
                        </button>
                      ))}
                    </div>
                    <div className="admin-form-actions">
                      <button
                        className="action-button-primary"
                        type="submit"
                        disabled={isSaving || !selectedTenant}
                      >
                        <KeyRound size={15} /> Guardar grupo
                      </button>
                    </div>
                  </form>
                </AdminPanel>

                <AdminPanel
                  icon={UsersRound}
                  title="Asignar grupos"
                  subtitle="Relaciona usuarios con grupos operativos."
                >
                  <form className="admin-form" onSubmit={handleAssignGroup}>
                    <label>
                      Usuario
                      <Select
                        value={assignGroupForm.userId}
                        onChange={(event) =>
                          setAssignGroupForm({
                            ...assignGroupForm,
                            userId: event.target.value,
                          })
                        }
                        required
                      >
                        <option value="">Selecciona usuario</option>
                        {memberships.map((member) => (
                          <option
                            key={member.membershipId}
                            value={member.userId}
                          >
                            {member.displayName || member.userId}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      Grupo
                      <Select
                        value={assignGroupForm.groupId}
                        onChange={(event) =>
                          setAssignGroupForm({
                            ...assignGroupForm,
                            groupId: event.target.value,
                          })
                        }
                        required
                      >
                        <option value="">Selecciona grupo</option>
                        {tenantGroups.map((group) => (
                          <option key={group.groupId} value={group.groupId}>
                            {group.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <div className="admin-form-actions">
                      <button
                        className="action-button-primary"
                        type="submit"
                        disabled={isSaving}
                      >
                        <UsersRound size={15} /> Asignar grupo
                      </button>
                    </div>
                  </form>
                  <CompactList
                    items={tenantUserGroups.map((row) => ({
                      id: row.assignmentId || `${row.userId}-${row.groupId}`,
                      title:
                        membersById.get(row.userId)?.displayName || row.userId,
                      detail: row.groupName,
                    }))}
                    empty="Sin grupos asignados."
                  />
                </AdminPanel>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
