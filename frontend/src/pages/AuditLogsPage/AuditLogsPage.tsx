import type { PageProps } from "@/app/router/useAppRouter.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import {
  fetchAuditLogs,
  type AuditLogEntry,
} from "@/features/audit-logs/api/audit-logs.api.ts";
import { KdsButton, KdsTextInput } from "@/shared/ui/kds/index";
import { DataTable, type DataTableColumn } from "@/shared/ui/kds/Table.tsx";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { PageState } from "@/shared/components/PageState.tsx";
import { useSidebarState } from "@/shared/hooks/useSidebarState.ts";
import { AppShell } from "@/shared/layouts/AppShell.tsx";
import { toError } from "@/shared/lib/errors.ts";
import { Sidebar } from "@/widgets/Sidebar/Sidebar.tsx";
import { Download, RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useState } from "react";

import "@/shared/styles/extensions/audit.css";

const PAGE_SIZE = 50;

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildAuditLogsCsv(rows: AuditLogEntry[]): string {
  const header = [
    "audit_id",
    "created_at",
    "action",
    "resource_type",
    "actor_user_id",
    "metadata",
  ]
    .map(csvSafeCell)
    .join(",");
  const body = rows.map((row) =>
    [
      row.audit_id,
      row.created_at,
      row.action,
      row.resource_type,
      row.actor_user_id || "",
      JSON.stringify(row.metadata ?? {}),
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...body].join("\n");
}

const AUDIT_COLUMNS: DataTableColumn<AuditLogEntry>[] = [
  {
    id: "created_at",
    header: "Fecha UTC",
    className: "audit-date",
    cell: (row) => (
      <time dateTime={row.created_at}>
        {row.created_at.replace(/^(\d{4}-\d\d-\d\d)T/, "$1 ")}
      </time>
    ),
  },
  {
    id: "action",
    header: "Acción",
    className: "audit-action",
    cell: (row) => (
      <code>
        {row.action.split(/(?<=_)/).map((part, index) => (
          <span key={index}>
            {part}
            <wbr />
          </span>
        ))}
      </code>
    ),
  },
  { id: "resource", header: "Recurso", cell: (row) => row.resource_type },
  {
    id: "actor",
    header: "Actor",
    cell: (row) => row.actor_user_id || "-",
  },
  {
    id: "metadata",
    header: "Detalle",
    className: "audit-detail",
    cell: (row) => <code>{JSON.stringify(row.metadata)}</code>,
  },
];

export function AuditLogsPage({ onNavigate }: PageProps) {
  const { workspaceControlClient, authClient, currentUser, logout } =
    useAuthContext();
  const auditClient = workspaceControlClient ?? authClient;
  const [sidebarOpen, setSidebarOpen] = useSidebarState();
  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const deferredActionFilter = useDeferredValue(actionFilter);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const page = await fetchAuditLogs(auditClient, {
          action: deferredActionFilter.trim() || undefined,
          limit: PAGE_SIZE,
          offset,
          signal,
        });
        if (signal?.aborted) return;
        setItems(page.items);
        setTotal(page.total);
      } catch (caught) {
        if (
          signal?.aborted ||
          (caught instanceof Error && caught.name === "AbortError")
        ) {
          return;
        }
        setError(
          toError(caught).message ||
            "No se pudo cargar el historial de auditoría.",
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [auditClient, deferredActionFilter, offset],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs]);

  const handleExportCsv = () => {
    const csv = buildAuditLogsCsv(items);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `krondocs-auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      sidebarOpen={sidebarOpen}
      onSidebarChange={setSidebarOpen}
      sidebar={
        <Sidebar
          collapsed={!sidebarOpen}
          activeRoute={appRoutes.auditLogs}
          onClose={() => setSidebarOpen(false)}
          onOpen={() => setSidebarOpen(true)}
          onLogout={logout}
          onNavigate={onNavigate}
          user={currentUser}
        />
      }
    >
      <main
        id="main-content"
        tabIndex={-1}
        className="settings-ai-page blandskron-screen"
      >
        <PageHeader
          eyebrow="KronDocs · Gobernanza"
          title="Auditoría de seguridad"
          description="Registro persistente de cambios administrativos (IA, permisos y operaciones críticas) sin exposición de secretos."
          icon={<ShieldAlert size={20} />}
        />
        <div
          className="audit-controls"
          role="group"
          aria-label="Controles de auditoría"
        >
          <label className="audit-filter">
            Filtrar acción
            <KdsTextInput
              id="audit-action-filter"
              placeholder="ej. ai_settings_write"
              value={actionFilter}
              onChange={(event) => {
                setActionFilter(event.target.value);
                setOffset(0);
              }}
            />
          </label>
          <div className="audit-actions">
            <KdsButton
              type="button"
              variant="secondary"
              onClick={handleExportCsv}
              disabled={loading || !!error || items.length === 0}
            >
              <Download size={15} aria-hidden="true" />
              Exportar CSV
            </KdsButton>
            <KdsButton
              type="button"
              variant="secondary"
              onClick={() => void loadLogs()}
              disabled={loading}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Actualizar
            </KdsButton>
          </div>
        </div>

        {loading && <PageState title="Cargando auditoría…" loading />}
        {!loading && error && (
          <div
            className="settings-ai-alert settings-ai-alert-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {!loading && !error && (
          <section
            className="audit-results"
            aria-label="Resultados de auditoría"
          >
            {items.length === 0 ? (
              <p className="audit-empty" role="status">
                <ShieldAlert size={15} aria-hidden="true" /> Sin eventos
                registrados para el filtro actual.
              </p>
            ) : (
              <>
                <div className="audit-summary">
                  <strong>Eventos</strong>
                  <span>{total}</span>
                </div>
                <DataTable
                  caption="Eventos de auditoría"
                  hideCaption
                  layout="stack"
                  className="audit-table"
                  columns={AUDIT_COLUMNS}
                  rows={items}
                  rowKey={(row) => row.audit_id}
                />
              </>
            )}
            {total > PAGE_SIZE && (
              <nav
                className="audit-pagination"
                aria-label="Paginación de auditoría"
              >
                <KdsButton
                  type="button"
                  variant="secondary"
                  disabled={offset === 0 || loading}
                  onClick={() =>
                    setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                  }
                >
                  Anterior
                </KdsButton>
                <span className="settings-ai-meta">
                  Mostrando {offset + 1}–
                  {Math.min(offset + items.length, total)} de {total}
                </span>
                <KdsButton
                  type="button"
                  variant="secondary"
                  disabled={offset + PAGE_SIZE >= total || loading}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                >
                  Siguiente
                </KdsButton>
              </nav>
            )}
          </section>
        )}
      </main>
    </AppShell>
  );
}
