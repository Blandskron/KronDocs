import { Icon } from "@/shared/ui/kds/Icon.tsx";
import type { Transfer } from "@/features/transfers/api/transfers.api.ts";
import { Download, UploadCloud, X } from "lucide-react";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { ModalDialog } from "../ModalDialog.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
interface TransferModalProps {
  error?: string;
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

export function TransferModal({
  error = "",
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
  if (!isOpen) return null;

  const visibleTransfers = transfers;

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

      {isLoading && <p className="transfer-state">Cargando procesos...</p>}
      {error && <InlineAlert status="error">{error}</InlineAlert>}
      {!isLoading && !visibleTransfers.length && (
        <p className="transfer-state">No hay cargas o descargas recientes.</p>
      )}

      {visibleTransfers.map((transfer) => {
        const Direction =
          transfer.direction === "DOWNLOAD" ? Download : UploadCloud;
        const isActive = transfer.status === "RUNNING";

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
                  {formatBytes(transfer.sizeBytes)} -{" "}
                  {formatStatus(transfer.status)}
                </span>
              </div>
              <b>{transfer.progress}%</b>
            </div>
            {isActive && (
              <div className="transfer-progress">
                <span style={{ width: `${transfer.progress}%` }} />
              </div>
            )}
          </div>
        );
      })}

      <p className="transfer-state">
        Cada limpieza elimina hasta 1000 procesos terminados y conserva los
        activos.
      </p>
      <p className="transfer-state">{transfers.length} procesos cargados</p>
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
          onClick={onClearHistory}
          busy={isClearing}
          disabled={!visibleTransfers.length}
        >
          Limpiar procesos terminados
        </Button>
      </div>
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

function formatBytes(value: number | null) {
  if (value == null) return "Tamaño no disponible";
  if (value === 0) return "0 B";
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
