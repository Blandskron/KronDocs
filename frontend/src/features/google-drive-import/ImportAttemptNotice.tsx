import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { pendingImportAttempt } from "./import-attempt.ts";
import type { DriveForm } from "./useDriveForm.ts";

export function ImportAttemptNotice({ drive }: { drive: DriveForm }) {
  const pending = drive.scope ? pendingImportAttempt(drive.scope) : null;
  if (!pending) return null;
  return (
    <InlineAlert
      status="warning"
      title="Importación sin confirmar"
      action={
        <>
          <Button disabled={drive.busy} onClick={() => drive.submit(pending)}>
            Consultar importación pendiente
          </Button>
          {/* Con conexión, el formulario ya ofrece dejar de esperar. */}
          {drive.importing && !drive.connection.connected && (
            <Button onClick={() => drive.cancel()}>Dejar de esperar</Button>
          )}
        </>
      }
    >
      Consulta la operación anterior antes de cambiar la selección.
    </InlineAlert>
  );
}
