import type { BadgeVariant } from "@/shared/ui/kds/Badge.tsx";

const STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "Pendiente", variant: "pending" },
  RUNNING: { label: "En curso", variant: "info" },
  DOWNLOADING: { label: "Descargando", variant: "info" },
  UPLOADING: { label: "Subiendo", variant: "info" },
  UPLOADED: { label: "Subido", variant: "info" },
  PROCESSING: { label: "Procesando", variant: "info" },
  PROCESSED: { label: "Procesado", variant: "success" },
  COMPLETED: { label: "Completado", variant: "success" },
  PARTIAL: { label: "Parcial", variant: "warning" },
  REVIEW_REQUIRED: { label: "Requiere revisión", variant: "warning" },
  FAILED: { label: "Fallido", variant: "danger" },
  PURGED: { label: "Archivado", variant: "neutral" },
};

/** Texto y tono de un estado de importación; los desconocidos se muestran tal cual. */
export function driveStatus(status: string) {
  return STATUS[status] ?? { label: status, variant: "neutral" as const };
}
