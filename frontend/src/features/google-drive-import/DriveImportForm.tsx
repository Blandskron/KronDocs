import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Textarea } from "@/shared/ui/kds/TextInput.tsx";
import { Cloud, X } from "lucide-react";
import type { DriveForm } from "./useDriveForm.ts";

/** Selector de Drive, archivos elegidos e importación. */
export function DriveImportForm({ drive }: { drive: DriveForm }) {
  const { busy, ready, fileIds, selectedFiles, pickerConfigured } = drive;
  return (
    <form
      className="drive-import-form"
      onSubmit={(event) => {
        event.preventDefault();
        void drive.submit();
      }}
    >
      {pickerConfigured ? (
        <Button disabled={busy || !ready} onClick={drive.openPicker}>
          <Icon icon={Cloud} size="compact" /> Abrir selector de Drive
        </Button>
      ) : (
        <p className="drive-note">
          El selector visual no está configurado en esta instalación. Pega los
          ID de los archivos.
        </p>
      )}
      {selectedFiles.length > 0 && (
        <ul className="drive-files" aria-label="Archivos seleccionados">
          {selectedFiles.map((file) => (
            <li key={file.fileId}>
              <span>{file.name || file.fileId}</span>
              <IconButton
                variant="ghost"
                disabled={busy}
                onClick={() => drive.removeFile(file.fileId)}
                aria-label={`Quitar ${file.name || file.fileId}`}
              >
                <Icon icon={X} size="compact" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <Field
        label="IDs de archivos de Google Drive"
        hint="Hasta 25 archivos, separados por comas o saltos de línea."
      >
        <Textarea
          disabled={busy}
          maxLength={3300}
          value={fileIds}
          onChange={(event) => drive.writeFileIds(event.target.value)}
          spellCheck={false}
          rows={4}
        />
      </Field>
      <div className="drive-actions">
        <Button
          type="submit"
          variant="primary"
          disabled={busy || !ready || !fileIds.trim()}
        >
          {busy ? "Importando…" : "Importar a KronDocs"}
        </Button>
        {drive.importing && (
          <Button onClick={() => drive.cancel()}>Dejar de esperar</Button>
        )}
      </div>
    </form>
  );
}
