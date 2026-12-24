import { Icon } from "@/shared/ui/kds/Icon.tsx";
import type { Transfer } from "@/features/transfers/api/transfers.api.ts";
import { ArrowUpDown, Download, UploadCloud } from "lucide-react";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { useId, useState } from "react";
import { ConfirmModal } from "../ConfirmModal/ConfirmModal.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Progress } from "@/shared/ui/kds/Progress.tsx";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { formatBytes, formatDate } from "@/shared/utils/format.ts";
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
  const titleId = useId();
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
    <Dialog
      size="medium"
      className="transfer-modal"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHeader
        titleId={titleId}
        title="Cargas y descargas"
        closeLabel="Cerrar cargas"
        onClose={onClose}
      />
      <DialogBody>
        {error && <InlineAlert status="error">{error}</InlineAlert>}
        {notice && <InlineAlert status="success">{notice}</InlineAlert>}
        {isEmpty && (
          <EmptyState
            as="div"
            compact
            headingLevel="h3"
            icon={ArrowUpDown}
            title="No hay cargas o descargas recientes."
          />
        )}
        <ul className="record-list">
          {visibleTransfers.map((transfer) => (
            <li key={transfer.transferId}>
              <TransferRecord transfer={transfer} />
            </li>
          ))}
        </ul>
        <p className="dialog-note" role="status">
          {isLoading
            ? "Cargando procesos..."
            : transfers.length === 1
              ? "1 proceso cargado"
              : `${transfers.length} procesos cargados`}
        </p>
      </DialogBody>
      <DialogFooter>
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
          onClick={() => setConfirming(true)}
          busy={isClearing}
          disabled={!canClear}
        >
          Limpiar procesos terminados
        </Button>
      </DialogFooter>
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
    </Dialog>
  );
}

function TransferRecord({ transfer }: { transfer: Transfer }) {
  const isDownload = transfer.direction === "DOWNLOAD";
  const reason =
    transfer.status === "FAILED" && typeof transfer.metadata?.error === "string"
      ? transfer.metadata.error
      : "";
  return (
    <>
      <div className="record">
        <Icon icon={isDownload ? Download : UploadCloud} />
        <div className="record-body">
          <strong>{transfer.filename}</strong>
          <small>
            {isDownload ? "Descarga" : "Carga"} ·{" "}
            {formatBytes(transfer.sizeBytes)}
            {transfer.createdAt && (
              <>
                {" · "}
                <time dateTime={transfer.createdAt}>
                  {formatDate(transfer.createdAt)}
                </time>
              </>
            )}
          </small>
          {reason && <small data-error>{reason}</small>}
        </div>
        <Badge variant={statusVariant(transfer.status)}>
          {formatStatus(transfer.status)}
        </Badge>
      </div>
      {["PENDING", "RUNNING"].includes(transfer.status) && (
        <Progress
          label={`Progreso de ${transfer.filename}`}
          value={transfer.progress}
        />
      )}
    </>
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
