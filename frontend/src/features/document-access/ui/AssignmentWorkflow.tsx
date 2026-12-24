import type { DocumentItem } from "@/entities/document/model/types.ts";
import type { listTenantMemberships } from "@/features/tenant-admin/api/tenant-admin.api.ts";
import { ModalDialog } from "@/shared/components/ModalDialog.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import { SectionHeading } from "@/features/document-library/ui/SectionHeading.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Badge, type BadgeVariant } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { ClipboardCheck, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Assignment } from "../api/document-access.api.ts";

const STATUS: Record<string, { label: string; variant?: BadgeVariant }> = {
  PENDING: { label: "Pendiente", variant: "pending" },
  SIGNED: { label: "Firmado", variant: "success" },
  APPROVED: { label: "Aprobado", variant: "success" },
  ACCEPTED: { label: "Aprobado", variant: "success" },
  REJECTED: { label: "Rechazado", variant: "danger" },
  VIEWED: { label: "Visto", variant: "info" },
  CANCELLED: { label: "Cancelado", variant: "danger" },
};

interface AssignmentForm {
  userId: string;
  allowDownload: boolean;
  dueAt: string;
}

export interface WorkflowPage {
  loading: boolean;
  error: string;
  hasMore: boolean;
  retry: () => void;
  loadMore: () => void;
}

export function AssignmentWorkflowList({
  assignments,
  mode,
  onAction,
  onDownload,
  pagination,
}: {
  assignments: Assignment[];
  mode: "assigned" | "managed";
  onAction: (
    assignment: Assignment,
    action: string,
    detail?: string,
  ) => Promise<boolean>;
  onDownload: (assignment: Assignment) => void;
  pagination: WorkflowPage;
}) {
  const [review, setReview] = useState<{
    assignment: Assignment;
    action: "reject" | "sign";
    value: string;
    failed?: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const isAssigned = mode === "assigned";

  return (
    <section className="library-section">
      <SectionHeading
        title={
          isAssigned ? "Documentos asignados a mí" : "Documentos que gestiono"
        }
        count={`${assignments.length} asignaciones cargadas`}
      />
      {assignments.map((assignment) => {
        const { label, variant } = STATUS[assignment.status] ?? {
          label: assignment.status,
        };
        const startReview = (action: "reject" | "sign") =>
          setReview({ assignment, action, value: "" });
        return (
          <Card
            as="article"
            className="assignment-card"
            key={assignment.assignmentId}
          >
            <div>
              <h3>Documento {assignment.documentId.slice(0, 8)}</h3>
              <Badge variant={variant}>{label}</Badge>
              <small>
                {[
                  isAssigned
                    ? assignment.assignedByUserId &&
                      `Asignado por ${assignment.assignedByUserId}`
                    : `Asignado a ${assignment.assignedToUserId}`,
                  assignment.dueAt && `Vence ${formatDate(assignment.dueAt)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            <div className="library-actions">
              {assignment.allowDownload && (
                <Button onClick={() => onDownload(assignment)}>
                  Descargar
                </Button>
              )}
              {isAssigned &&
                ["PENDING", "VIEWED"].includes(assignment.status) && (
                  <>
                    <Button onClick={() => startReview("reject")}>
                      Rechazar
                    </Button>
                    <Button onClick={() => startReview("sign")}>Firmar</Button>
                    <Button
                      variant="primary"
                      onClick={() => onAction(assignment, "accept")}
                    >
                      Aprobar
                    </Button>
                  </>
                )}
              {isAssigned && assignment.status === "ACCEPTED" && (
                <Button onClick={() => startReview("sign")}>Firmar</Button>
              )}
              {!isAssigned && assignment.status === "PENDING" && (
                <Button onClick={() => onAction(assignment, "cancel")}>
                  Cancelar
                </Button>
              )}
            </div>
          </Card>
        );
      })}
      {!assignments.length && !pagination.loading && !pagination.error && (
        <EmptyState
          as="div"
          headingLevel="h3"
          icon={ClipboardCheck}
          title={
            isAssigned
              ? "No tienes documentos asignados."
              : "Aún no gestionas asignaciones."
          }
        />
      )}
      {review && (
        <ModalDialog
          className="move-document-modal"
          aria-labelledby="review-title"
          onClose={() => {
            if (!saving) setReview(null);
          }}
        >
          <h3 id="review-title">
            {review.action === "reject"
              ? "Rechazar asignación"
              : "Registrar firma simple"}
          </h3>
          <form
            className="assign-document-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving || !review.value.trim()) return;
              setSaving(true);
              try {
                if (
                  await onAction(
                    review.assignment,
                    review.action,
                    review.value.trim(),
                  )
                )
                  setReview(null);
                else setReview({ ...review, failed: true });
              } finally {
                setSaving(false);
              }
            }}
          >
            <label>
              {review.action === "reject"
                ? "Motivo del rechazo"
                : "Nombre para la firma simple"}
              <input
                required
                maxLength={review.action === "reject" ? 2000 : 4096}
                value={review.value}
                disabled={saving}
                onChange={(event) =>
                  setReview({ ...review, value: event.target.value })
                }
              />
            </label>
            {review.failed && (
              <p role="alert">
                No se pudo guardar. Revisa el estado de la asignación antes de
                volver a intentarlo.
              </p>
            )}
            <footer>
              <button
                type="button"
                disabled={saving}
                onClick={() => setReview(null)}
              >
                Volver
              </button>
              <button type="submit" disabled={saving || !review.value.trim()}>
                {saving ? "Guardando…" : "Confirmar"}
              </button>
            </footer>
          </form>
        </ModalDialog>
      )}
      <WorkflowPagination page={pagination} />
    </section>
  );
}

export function WorkflowPagination({ page }: { page: WorkflowPage }) {
  if (page.loading) return <p role="status">Cargando…</p>;
  if (!page.error && !page.hasMore) return null;
  return (
    <div className="library-actions">
      <Button onClick={page.error ? page.retry : page.loadMore}>
        {page.error ? "Reintentar" : "Cargar más"}
      </Button>
    </div>
  );
}

export function AssignDocumentModal({
  document,
  form,
  isOpen,
  users,
  onChange,
  onClose,
  onSubmit,
}: {
  document: DocumentItem | null;
  form: AssignmentForm;
  isOpen: boolean;
  users: Awaited<ReturnType<typeof listTenantMemberships>>;
  onChange: (form: AssignmentForm) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      className="move-document-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <ModalDialog
        onClose={onClose}
        className="move-document-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-document-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <p>Asignar documento</p>
            <h3 id="assign-document-title">
              {document?.filename || "Documento"}
            </h3>
          </div>
          <button
            className="icon-action-button"
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={17} />
          </button>
        </header>
        <form className="assign-document-form" onSubmit={onSubmit}>
          <label>
            Usuario destino
            <select
              value={form.userId}
              onChange={(event) =>
                onChange({ ...form, userId: event.target.value })
              }
              required
            >
              <option value="">Selecciona usuario</option>
              {users.map((user) => (
                <option key={user.userId} value={user.userId}>
                  {user.displayName} {user.email ? `- ${user.email}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Vencimiento
            <input
              type="datetime-local"
              value={form.dueAt}
              onChange={(event) =>
                onChange({ ...form, dueAt: event.target.value })
              }
            />
          </label>
          <label className="assign-checkbox">
            <input
              type="checkbox"
              checked={form.allowDownload}
              onChange={(event) =>
                onChange({ ...form, allowDownload: event.target.checked })
              }
            />
            Permitir descarga
          </label>
          <footer>
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit">Asignar</button>
          </footer>
        </form>
      </ModalDialog>
    </div>
  );
}
