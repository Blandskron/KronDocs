import { Button } from "@/shared/ui/kds/Button.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";

export function TransferWarning({
  warning,
  onDismiss,
}: {
  warning?: string;
  onDismiss: () => void;
}) {
  if (!warning) return null;
  return (
    <InlineAlert
      status="warning"
      action={
        <Button variant="ghost" onClick={onDismiss}>
          Cerrar aviso
        </Button>
      }
    >
      {warning}
    </InlineAlert>
  );
}
