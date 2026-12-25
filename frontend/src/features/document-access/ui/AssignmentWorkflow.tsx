import { formatDate } from "@/shared/utils/format.ts";
import { SectionHeading } from "@/features/document-library/ui/SectionHeading.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Badge, type BadgeVariant } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { ClipboardCheck } from "lucide-react";
import { useState } from "react";
import type { Assignment } from "../api/document-access.api.ts";
import {
  ReviewAssignmentDialog,
  type ReviewAction,
} from "./ReviewAssignmentDialog.tsx";

const STATUS: Record<string, { label: string; variant?: BadgeVariant }> = {
  PENDING: { label: "Pendiente", variant: "pending" },
  SIGNED: { label: "Firmado", variant: "success" },
  APPROVED: { label: "Aprobado", variant: "success" },
  ACCEPTED: { label: "Aprobado", variant: "success" },
  REJECTED: { label: "Rechazado", variant: "danger" },
  VIEWED: { label: "Visto", variant: "info" },
  CANCELLED: { label: "Cancelado", variant: "danger" },
};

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
    action: ReviewAction;
  } | null>(null);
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
        const startReview = (action: ReviewAction) =>
          setReview({ assignment, action });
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
        <ReviewAssignmentDialog
          action={review.action}
          onClose={() => setReview(null)}
          onConfirm={(detail) =>
            onAction(review.assignment, review.action, detail)
          }
        />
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
