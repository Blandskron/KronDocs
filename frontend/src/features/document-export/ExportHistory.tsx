import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Badge, type BadgeVariant } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { formatBytes } from "@/shared/utils/format.ts";
import { FileText } from "lucide-react";
import { useId } from "react";
import type { useExports } from "./useExports.ts";

const STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  COMPLETED: { label: "Disponible", variant: "success" },
  EXPIRED: { label: "Expirado", variant: "neutral" },
  MIGRATION_REQUIRED: { label: "Requiere revisión", variant: "warning" },
};

export function ExportHistory({
  isOpen,
  onClose,
  exports,
}: {
  isOpen: boolean;
  onClose: () => void;
  exports: ReturnType<typeof useExports>;
}) {
  const title = useId();
  if (!isOpen) return null;
  const { items, loading, controller } = exports;
  const busy = Boolean(exports.busyKey);
  return (
    <Dialog
      size="medium"
      className="export-history"
      aria-labelledby={title}
      onClose={onClose}
    >
      <DialogHeader
        titleId={title}
        title="Mis PDFs"
        closeLabel="Cerrar historial PDF"
        onClose={onClose}
      />
      <DialogBody>
        <p className="dialog-note">
          Se conservan durante 30 días. Eliminar libera espacio; los archivos
          heredados se conservan para revisión.
        </p>
        {exports.error && (
          <InlineAlert status="error" urgent>
            {exports.error}
          </InlineAlert>
        )}
        {exports.success && (
          <InlineAlert status="success">{exports.success}</InlineAlert>
        )}
        {!loading && !exports.error && items.length === 0 && (
          <EmptyState
            as="div"
            compact
            headingLevel="h3"
            icon={FileText}
            title="No hay PDFs guardados."
          />
        )}
        <ul className="record-list">
          {items.map((row) => {
            const { label, variant } = STATUS[row.status] ?? {
              label: "No disponible",
            };
            return (
              <li key={row.exportId}>
                <div className="record">
                  <Icon icon={FileText} />
                  <div className="record-body">
                    <strong>{row.title}</strong>
                    <small>{formatBytes(row.fileSizeBytes)}</small>
                  </div>
                  <Badge variant={variant}>{label}</Badge>
                </div>
                <div className="record-actions">
                  <Button
                    disabled={busy || row.status !== "COMPLETED"}
                    onClick={() => controller.download(row)}
                    aria-label={`Descargar ${row.title}`}
                  >
                    Descargar
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => controller.remove(row)}
                    aria-label={`Eliminar ${row.title}`}
                  >
                    Eliminar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="dialog-note" role="status">
          {loading
            ? "Cargando PDFs…"
            : items.length === 1
              ? "1 PDF cargado"
              : `${items.length} PDFs cargados`}
        </p>
      </DialogBody>
      <DialogFooter>
        {busy && (
          <Button onClick={controller.cancelPending}>
            Cancelar operación PDF
          </Button>
        )}
        {exports.nextCursor && (
          <Button disabled={loading} onClick={controller.loadMore}>
            Cargar más PDFs
          </Button>
        )}
        <Button disabled={loading} onClick={controller.refresh}>
          Actualizar PDFs
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
