import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Dialog } from "@/shared/ui/kds/Dialog.tsx";
import type { ReactNode } from "react";
import { useId } from "react";

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmText = "Eliminar",
  cancelText = "Cancelar",
  error,
  busy = false,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** Motivo por el que falló la acción; el diálogo sigue abierto para reintentar. */
  error?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId(),
    messageId = useId();
  if (!isOpen) return null;
  return (
    <Dialog
      className="confirm-modal"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onClose={onCancel}
    >
      <h3 id={titleId}>{title}</h3>
      <p id={messageId}>{message}</p>
      {error && (
        <InlineAlert status="error" urgent>
          {error}
        </InlineAlert>
      )}
      <div className="confirm-modal-actions">
        {/* La acción segura recibe el foco inicial en una confirmación destructiva. */}
        <Button autoFocus onClick={onCancel}>
          {cancelText}
        </Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>
          {confirmText}
        </Button>
      </div>
    </Dialog>
  );
}
