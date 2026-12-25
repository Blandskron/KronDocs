import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Inset } from "@/shared/ui/kds/Card.tsx";
import type { DriveConnection } from "./types.ts";
import type { DriveForm } from "./useDriveForm.ts";

function connectionProblem({ enabled, grantStatus, busy }: DriveConnection) {
  if (enabled === false)
    return "La integración con Google Drive está deshabilitada.";
  if (grantStatus === "LEGACY")
    return "La conexión anterior requiere revisión de cifrado o una nueva autorización.";
  if (grantStatus === "REAUTH_REQUIRED")
    return "Autoriza Google Drive nuevamente para continuar.";
  if (grantStatus === "REVOKE_PENDING")
    return "Falta que Google confirme la desconexión. Puedes reintentarla.";
  if (busy)
    return "Hay una operación de conexión en curso. Actualiza el estado antes de continuar.";
  return "";
}

/** Cuenta conectada, avisos de la conexión y sus acciones. */
export function DriveConnectionNotice({ drive }: { drive: DriveForm }) {
  const { connection, busy } = drive;
  const { connected, providerAccountEmail, grantStatus } = connection;
  const problem = connectionProblem(connection);
  const canDisconnect =
    (connection.version || 0) > 0 && grantStatus !== "DISCONNECTED";
  return (
    <>
      <Inset layout="row">
        <span className="drive-account">
          <Badge variant={connected ? "success" : "neutral"}>
            {connected ? "Conectado" : "Sin conexión"}
          </Badge>
          {connected
            ? providerAccountEmail
            : "Conecta Google Drive para importar archivos seleccionados."}
        </span>
        <div className="drive-actions">
          {(connection.busy || connection.enabled == null) && (
            <Button disabled={busy} onClick={drive.refresh}>
              Actualizar conexión
            </Button>
          )}
          {canDisconnect && (
            <Button
              disabled={busy || connection.busy}
              onClick={drive.disconnect}
            >
              {grantStatus === "REVOKE_PENDING"
                ? "Reintentar desconexión"
                : "Desconectar Google Drive"}
            </Button>
          )}
        </div>
      </Inset>
      {problem && <InlineAlert status="warning">{problem}</InlineAlert>}
    </>
  );
}

/** Autoriza la cuenta. También renueva una conexión que ya existe. */
export function DriveConnectButton({ drive }: { drive: DriveForm }) {
  return (
    <Button
      variant="primary"
      disabled={
        drive.busy ||
        !drive.ready ||
        drive.connection.grantStatus === "REVOKE_PENDING"
      }
      onClick={drive.connect}
    >
      {drive.connection.connected ? "Reconectar" : "Conectar Google Drive"}
    </Button>
  );
}
