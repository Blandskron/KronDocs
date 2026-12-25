import { FileDropzone } from "@/shared/ui/FileDropzone.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { Progress } from "@/shared/ui/kds/Progress.tsx";
import { useState, type FormEvent } from "react";
import type { useLibraryUpload } from "../hooks/useLibraryUpload.ts";
import {
  describeDocumentUploadProblem,
  DOCUMENT_ACCEPT,
} from "../lib/upload-policy.ts";

/** Sube un documento a la biblioteca y muestra su avance (FB-17). */
export function UploadDialog({
  upload,
  onClose,
}: {
  upload: ReturnType<typeof useLibraryUpload>;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const uploading = upload.status === "uploading";
  const problem = file && describeDocumentUploadProblem(file);
  const error = problem || (upload.status === "error" ? upload.error : "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || problem || uploading) return;
    // Si falla, el archivo sigue elegido para reintentar.
    if (await upload.start(file)) setFile(null);
  }

  return (
    <Dialog size="medium" aria-labelledby="upload-title" onClose={onClose}>
      <DialogHeader
        titleId="upload-title"
        eyebrow="Biblioteca"
        title="Subir documento"
        onClose={onClose}
      />
      <form onSubmit={submit} aria-busy={uploading}>
        <DialogBody>
          {error && (
            <InlineAlert status="error" urgent>
              {error}
            </InlineAlert>
          )}
          {upload.status === "done" && !file && (
            <InlineAlert status="success">
              «{upload.filename}» ya está en tu biblioteca.
            </InlineAlert>
          )}
          {uploading ? (
            <>
              <p role="status">Subiendo e indexando «{upload.filename}»…</p>
              <Progress label={`Carga de ${upload.filename}`} />
              <p className="dialog-note">
                Puedes cerrar esta ventana: la carga continúa y queda en «Cargas
                y descargas».
              </p>
            </>
          ) : (
            <FileDropzone
              label="Seleccionar documento"
              title="Arrastra un archivo o haz clic para elegirlo"
              hint="PDF, Word, Excel, PowerPoint, texto, Markdown, CSV o imagen PNG, JPG o TIFF, hasta 20 MiB. El texto de imágenes y PDF escaneados se reconoce con OCR."
              accept={DOCUMENT_ACCEPT}
              files={file ? [file] : []}
              invalid={Boolean(problem)}
              onFiles={([chosen]) => {
                upload.reset();
                setFile(chosen);
              }}
            />
          )}
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Cerrar</Button>
          <Button
            type="submit"
            variant="primary"
            busy={uploading}
            disabled={!file || Boolean(problem)}
          >
            {uploading ? "Subiendo…" : "Subir"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
