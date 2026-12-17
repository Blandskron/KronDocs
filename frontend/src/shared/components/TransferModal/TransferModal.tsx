import { Icon } from "@/shared/ui/kds/Icon.tsx";
import type { Transfer } from "@/features/transfers/api/transfers.api.ts";
import { Download, UploadCloud, X } from "lucide-react";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { useState } from "react";
import { ConfirmModal } from "../ConfirmModal/ConfirmModal.tsx";
import { ModalDialog } from "../ModalDialog.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import type { BadgeVariant } from "@/shared/ui/kds/Badge.tsx";
interface TransferModalProps {
  error?: string;
  notice?: string;
  isLoading?: boolean;
  isClearing?: boolean;
  hasMore?: boolean;
  onLoadMore: () => void;
  onRefresh: () => void;
  isOpen: boolean;
  onClearHistory: () => void;
  onClose: () => void;
  transfers?: Transfer[];
}

const TERMINAL = ["COMPLETED", "FAILED", "CANCELLED"];

export function TransferModal({
  error = "",
  notice = "",
  isLoading = false,
  isClearing = false,
  hasMore = false,
  onLoadMore,
  onRefresh,
  isOpen,
  onClearHistory,
  onClose,
  transfers = [],
}: TransferModalProps) {
  const [confirming, setConfirming] = useState(false);
  if (!isOpen) return null;

  const visibleTransfers = transfers;
  // Limpiar solo tiene efecto si hay terminales cargados o más páginas por revisar.
  const canClear =
    !isLoading &&
    (hasMore || visibleTransfers.some((row) => TERMINAL.includes(row.status)));
  // Un fallo de carga no es un historial vacío: solo se afirma vacío tras una respuesta válida.
  const isEmpty = !isLoading && !error && !visibleTransfers.length;

  return (
    <ModalDialog
      className="transfer-modal"
      aria-label="Cargas y descargas"
      onClose={onClose}
    >
      <IconButton
        variant="ghost"
        className="transfer-close"
        onClick={onClose}
        aria-label="Cerrar cargas"
      >
        <Icon icon={X} />
      </IconButton>
      <h3>
        <Icon icon={UploadCloud} />
        Cargas y descargas
      </h3>

      {error && <InlineAlert status="error">{error}</InlineAlert>}
      {notice && <InlineAlert status="success">{notice}</InlineAlert>}
      {isEmpty && (
        <p className="transfer-state">No hay cargas o descargas recientes.</p>
      )}

      {visibleTransfers.map((transfer) => {
        const Direction =
          transfer.direction === "DOWNLOAD" ? Download : UploadCloud;
        const isActive = ["PENDING", "RUNNING"].includes(transfer.status);
        const reason =
          transfer.status === "FAILED" &&
          typeof transfer.metadata?.error === "string"
            ? transfer.metadata.error
            : "";

        return (
          <div
            className={`transfer-row ${isActive ? "active" : ""}`.trim()}
            key={transfer.transferId}
          >
            <div className="transfer-item">
              <Icon icon={Direction} />
              <div>
                <strong>{transfer.filename}</strong>
                <span>
                  {transfer.direction === "DOWNLOAD" ? "Descarga" : "Carga"} ·{" "}
                  {formatBytes(transfer.sizeBytes)}
                  {transfer.createdAt && (
                    <>
                      {" · "}
                      <time dateTime={transfer.createdAt}>
                        {formatDate(transfer.createdAt)}
                      </time>
                    </>
                  )}
                </span>
                {reason && <span className="transfer-reason">{reason}</span>}
              </div>
              <Badge variant={statusVariant(transfer.status)}>
                {formatStatus(transfer.status)}
              </Badge>
            </div>
            {isActive && (
              <div
                className="transfer-progress"
                role="progressbar"
                aria-label={`Progreso de ${transfer.filename}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={transfer.progress}
              >
                <span style={{ width: `${transfer.progress}%` }} />
              </div>
            )}
          </div>
        );
      })}

      <p className="transfer-state" role="status">
        {isLoading
          ? "Cargando procesos..."
          : transfers.length === 1
            ? "1 proceso cargado"
            : `${transfers.length} procesos cargados`}
      </p>
      <div className="transfer-actions">
        <Button onClick={onRefresh} disabled={isLoading || isClearing}>
          Actualizar historial
        </Button>
        {hasMore && (
          <Button onClick={onLoadMore} disabled={isLoading || isClearing}>
            Cargar más procesos
          </Button>
        )}
        <Button
          variant="danger"
          className="transfer-clear"
          onClick={() => setConfirming(true)}
          busy={isClearing}
          disabled={!canClear}
        >
          Limpiar procesos terminados
        </Button>
      </div>
      <ConfirmModal
        isOpen={confirming}
        title="Limpiar procesos terminados"
        message="Se eliminarán de tu historial hasta 1000 procesos completados, fallidos o cancelados. Los procesos activos y los documentos no cambian. Esta acción no se puede deshacer."
        confirmText="Limpiar"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onClearHistory();
        }}
      />
    </ModalDialog>
  );
}

function formatStatus(status: string) {
  const labels: Record<string, string> = {
    PENDING: "Pendiente",
    RUNNING: "En proceso",
    COMPLETED: "Completado",
    FAILED: "Fallido",
    CANCELLED: "Cancelado",
  };
  return labels[status] || status;
}

function statusVariant(status: string): BadgeVariant {
  const variants: Record<string, BadgeVariant> = {
    PENDING: "pending",
    RUNNING: "info",
    COMPLETED: "success",
    FAILED: "danger",
    CANCELLED: "neutral",
  };
  return variants[status] || "neutral";
}

function formatBytes(value: number | null) {
  if (value == null) return "Tamaño no disponible";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
