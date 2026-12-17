import { Cloud, X } from "lucide-react";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { Dialog } from "@/shared/ui/kds/Dialog.tsx";
import { ImportAttemptNotice } from "./ImportAttemptNotice.tsx";
import type { DriveImportViewProps } from "./ui-types.ts";
export function GoogleDriveImportModal({
  history,
  onCancel,
  error,
  connection,
  fileIds,
  isBusy,
  isOpen,
  pickerConfigured,
  selectedFiles = [],
  onClose,
  onConnect,
  onDisconnect,
  operationScope,
  onFileIdsChange,
  onImport,
  onOpenPicker,
}: DriveImportViewProps & {
  error: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <Dialog
      onClose={onClose}
      className="move-document-modal google-drive-import-modal"
      aria-labelledby="google-drive-import-title"
    >
      <header>
        <div>
          <p>Importar archivos</p>
          <h3 id="google-drive-import-title">Google Drive</h3>
        </div>
        <IconButton variant="ghost" onClick={onClose} aria-label="Cerrar">
          <X size={17} aria-hidden="true" />
        </IconButton>
      </header>
      <form className="google-drive-import-form" onSubmit={onImport}>
        {error && <p role="alert">{error}</p>}
        {history}
        {isBusy && <Button onClick={onCancel}>Dejar de esperar</Button>}
        <ImportAttemptNotice
          scope={operationScope}
          isBusy={isBusy}
          onRetry={onImport}
        />
        {!connection?.enabled && (
          <p role="status">La integración Google Drive está deshabilitada.</p>
        )}
        {connection?.grantStatus === "LEGACY" && (
          <p role="status">
            La conexión anterior requiere revisión de cifrado o una nueva
            autorización.
          </p>
        )}
        {connection?.grantStatus === "REAUTH_REQUIRED" && (
          <p role="status">Autoriza Google Drive nuevamente para continuar.</p>
        )}
        {connection?.grantStatus === "REVOKE_PENDING" && (
          <p role="status">
            Desconexión pendiente de confirmar con Google. Puedes reintentarla.
          </p>
        )}
        {(connection.version || 0) > 0 &&
          connection?.grantStatus !== "DISCONNECTED" && (
            <Button disabled={isBusy || connection.busy} onClick={onDisconnect}>
              {connection.grantStatus === "REVOKE_PENDING"
                ? "Reintentar desconexión"
                : "Desconectar Google Drive"}
            </Button>
          )}
        <div
          className={`google-drive-status ${connection?.connected ? "connected" : ""}`}
        >
          <Cloud size={18} />
          <span>
            {connection?.connected
              ? `Conectado${connection.providerAccountEmail ? ` como ${connection.providerAccountEmail}` : ""}`
              : "Conecta Google Drive para importar archivos seleccionados."}
          </span>
        </div>
        {!connection?.connected && (
          <Button
            variant="primary"
            disabled={
              isBusy ||
              !connection?.enabled ||
              connection?.grantStatus === "REVOKE_PENDING"
            }
            onClick={onConnect}
          >
            <Cloud size={16} aria-hidden="true" /> Conectar Google Drive
          </Button>
        )}
        {connection?.connected && (
          <>
            <Button
              variant="primary"
              onClick={onOpenPicker}
              disabled={
                !connection?.enabled ||
                connection.busy ||
                !pickerConfigured ||
                isBusy
              }
            >
              <Cloud size={16} aria-hidden="true" /> Abrir selector de Drive
            </Button>
            {!pickerConfigured && (
              <p className="google-drive-help">
                Falta VITE_GOOGLE_PICKER_API_KEY para abrir el selector visual
                de Google Drive.
              </p>
            )}
            {selectedFiles.length > 0 && (
              <div className="google-drive-picked-files">
                {selectedFiles.map((file) => (
                  <span key={file.fileId}>{file.name || file.fileId}</span>
                ))}
              </div>
            )}
            <label>
              IDs de archivos de Google Drive
              <textarea
                disabled={isBusy}
                maxLength={3300}
                value={fileIds}
                onChange={(event) => onFileIdsChange(event.target.value)}
                placeholder="El selector completara este campo. Tambien puedes pegar fileId separados por coma o salto de linea."
                rows={5}
              />
            </label>
            <footer>
              <Button onClick={onClose}>Cancelar</Button>
              <Button
                type="submit"
                variant="primary"
                disabled={
                  !connection?.enabled ||
                  connection.busy ||
                  isBusy ||
                  !fileIds.trim()
                }
              >
                {isBusy ? "Importando..." : "Importar"}
              </Button>
            </footer>
          </>
        )}
      </form>
    </Dialog>
  );
}
