import { Button } from "@/shared/ui/kds/Button.tsx";

export function TransferWarning({
  warning,
  onDismiss,
}: {
  warning?: string;
  onDismiss: () => void;
}) {
  if (!warning) return null;
  return (
    <p role="status" className="transfer-state error">
      {warning}{" "}
      <Button variant="ghost" onClick={onDismiss}>
        Cerrar aviso
      </Button>
    </p>
  );
}
