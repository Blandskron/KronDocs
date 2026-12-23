import { Button } from "@/shared/ui/kds/Button.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";

export function TransferWarning({
  warning,
  onDismiss,
  onOpenHistory,
}: {
  warning?: string;
  onDismiss: () => void;
  onOpenHistory?: () => void;
}) {
  if (!warning) return null;
  return (
    <InlineAlert
      status="warning"
      action={
        <>
          {onOpenHistory && (
            <Button variant="ghost" onClick={onOpenHistory}>
              Ver historial
            </Button>
          )}
          <Button variant="ghost" onClick={onDismiss}>
            Cerrar aviso
          </Button>
        </>
      }
    >
      {warning}
    </InlineAlert>
  );
}
