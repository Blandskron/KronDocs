import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import {
  fetchAuditLogs,
  type AuditLogEntry,
  type AuditLogOrder,
} from "@/features/audit-logs/api/audit-logs.api.ts";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Pagination } from "@/shared/ui/kds/Pagination.tsx";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { DataTable, type DataTableColumn } from "@/shared/ui/kds/Table.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { PageState } from "@/shared/components/PageState.tsx";
import { toError } from "@/shared/lib/errors.ts";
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

export function AuditLogsPage() {
  const { workspaceControlClient: auditClient } = useAuthContext();
  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const deferredActionFilter = useDeferredValue(actionFilter);
  const [order, setOrder] = useState<AuditLogOrder>("desc");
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
          order,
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
    [auditClient, deferredActionFilter, order, offset],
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
    <main id="main-content" tabIndex={-1} className="audit-page">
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
        <Field
          label="Filtrar acción"
          hint="Escribe el nombre exacto de la acción."
          className="audit-filter"
        >
          <TextInput
            placeholder="ej. ai_settings_write"
            value={actionFilter}
            onChange={(event) => {
              setActionFilter(event.target.value);
              setOffset(0);
            }}
          />
        </Field>
        <Field label="Orden" className="audit-order">
          <Select
            value={order}
            onChange={(event) => {
              setOrder(event.target.value === "asc" ? "asc" : "desc");
              setOffset(0);
            }}
          >
            <option value="desc">Más recientes primero</option>
            <option value="asc">Más antiguos primero</option>
          </Select>
        </Field>
        <div className="audit-actions">
          <Button
            onClick={handleExportCsv}
            disabled={loading || !!error || items.length === 0}
          >
            <Icon icon={Download} size="compact" />
            Exportar CSV
          </Button>
          <Button onClick={() => void loadLogs()} disabled={loading}>
            <Icon icon={RefreshCw} size="compact" />
            Actualizar
          </Button>
        </div>
      </div>

      {loading && <PageState title="Cargando auditoría…" loading inline />}
      {!loading && error && (
        <InlineAlert
          status="error"
          urgent
          title="No se pudo cargar la auditoría"
          action={<Button onClick={() => void loadLogs()}>Reintentar</Button>}
        >
          {error}
        </InlineAlert>
      )}

      {!loading && !error && (
        <section className="audit-results" aria-label="Resultados de auditoría">
          {items.length === 0 ? (
            <EmptyState
              as="div"
              role="status"
              icon={ShieldAlert}
              title="Sin eventos registrados"
              description="No hay actividad para el filtro actual."
            />
          ) : (
            <>
              <div className="audit-summary">
                <strong>Eventos</strong>
                <Badge>{total}</Badge>
              </div>
              <DataTable
                caption="Eventos de auditoría"
                hideCaption
                layout="stack"
                className="audit-table"
                columns={AUDIT_COLUMNS.map((column) =>
                  column.id === "created_at"
                    ? {
                        ...column,
                        sort: order === "asc" ? "ascending" : "descending",
                      }
                    : column,
                )}
                rows={items}
                rowKey={(row) => row.audit_id}
              />
            </>
          )}
          {total > PAGE_SIZE && (
            <Pagination
              className="audit-pagination"
              label="Paginación de auditoría"
              status={`Mostrando ${offset + 1}–${Math.min(offset + items.length, total)} de ${total}`}
              hasPrevious={offset > 0}
              hasNext={offset + PAGE_SIZE < total}
              onPrevious={() =>
                setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
              }
              onNext={() => setOffset((prev) => prev + PAGE_SIZE)}
              previousLabel="Anterior"
              nextLabel="Siguiente"
            />
          )}
        </section>
      )}
    </main>
  );
}
