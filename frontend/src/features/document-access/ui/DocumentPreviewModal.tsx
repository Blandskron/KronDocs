import type { DocumentPreview } from "@/entities/document/model/types.ts";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { Dialog, DialogHeader } from "@/shared/ui/kds/Dialog.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Download, FileText } from "lucide-react";

/** Formatos de imagen que los navegadores muestran; TIFF, por ejemplo, no. */
const IMAGE_TYPES = /^image\/(png|jpeg|gif|webp)$/;

export function DocumentPreviewModal({
  preview,
  onClose,
  onDownload,
}: {
  preview: DocumentPreview;
  onClose: () => void;
  /** Sin permiso de descarga se omite y no se ofrece. */
  onDownload?: () => void;
}) {
  const { contentType, filename, highlightText, page, section, url } = preview;
  const isPdf = contentType === "application/pdf";
  return (
    <Dialog
      size="full"
      className="document-preview"
      aria-labelledby="document-preview-title"
      onClose={onClose}
    >
      <DialogHeader
        titleId="document-preview-title"
        eyebrow={["Vista previa", page && `Página ${page}`, section]
          .filter(Boolean)
          .join(" · ")}
        title={filename}
        closeLabel="Cerrar vista previa"
        onClose={onClose}
        actions={
          onDownload && (
            <IconButton
              variant="ghost"
              onClick={onDownload}
              aria-label="Descargar documento"
            >
              <Icon icon={Download} />
            </IconButton>
          )
        }
      />
      {highlightText && (
        <InlineAlert title="Fragmento citado">{highlightText}</InlineAlert>
      )}
      {isPdf ? (
        // Sin sandbox: Chromium no abre su lector de PDF dentro de uno.
        <iframe
          src={page ? `${url.split("#")[0]}#page=${page}` : url}
          title={filename}
        />
      ) : IMAGE_TYPES.test(contentType) ? (
        <div className="document-preview-image">
          <img src={url} alt={`Vista previa de ${filename}`} />
        </div>
      ) : (
        <EmptyState
          as="div"
          headingLevel="h3"
          icon={FileText}
          title="Este formato no se puede previsualizar"
          description={onDownload && "Descárgalo para abrirlo en tu equipo."}
          action={
            onDownload && (
              <Button variant="primary" onClick={onDownload}>
                Descargar
              </Button>
            )
          }
        />
      )}
    </Dialog>
  );
}
