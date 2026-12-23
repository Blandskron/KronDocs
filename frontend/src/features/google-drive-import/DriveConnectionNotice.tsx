import { Button } from "@/shared/ui/kds/Button.tsx";
import type { DriveImportViewProps } from "./ui-types.ts";

export function DriveConnectionNotice({
  connection,
  isBusy,
  onRefresh,
  onDisconnect,
}: Pick<
  DriveImportViewProps,
  "connection" | "isBusy" | "onRefresh" | "onDisconnect"
>) {
  const pending = connection.grantStatus === "REVOKE_PENDING";
  const unavailable = connection.enabled == null;
  return (
    <>
      {connection.enabled === false && (
        <p role="status">La integración Google Drive está deshabilitada.</p>
      )}
      {connection.grantStatus === "LEGACY" && (
        <p role="status">
          La conexión anterior requiere revisión de cifrado o una nueva
          autorización.
        </p>
      )}
      {connection.grantStatus === "REAUTH_REQUIRED" && (
        <p role="status">Autoriza Google Drive nuevamente para continuar.</p>
      )}
      {pending && (
        <p role="status">
          Desconexión pendiente de confirmar con Google. Puedes reintentarla.
        </p>
      )}
      {connection.busy && (
        <p role="status">
          Hay una operación de conexión en curso. Actualiza el estado antes de
          continuar.
        </p>
      )}
      {(connection.busy || unavailable) && (
        <Button type="button" disabled={isBusy} onClick={onRefresh}>
          Actualizar conexión
        </Button>
      )}
      {(connection.version || 0) > 0 &&
        connection.grantStatus !== "DISCONNECTED" && (
          <Button
            type="button"
            disabled={isBusy || connection.busy}
            onClick={onDisconnect}
          >
            {pending ? "Reintentar desconexión" : "Desconectar Google Drive"}
          </Button>
        )}
    </>
  );
}
