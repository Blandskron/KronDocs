import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { formatBytes } from "@/shared/utils/format.ts";
import { UploadCloud } from "lucide-react";
import { useId, useState } from "react";
import "@/shared/styles/extensions/dropzone.css";

export type FileDropzoneProps = {
  /** Nombre accesible del selector de archivos. */
  label: string;
  /** Invitación visible mientras no hay archivos. */
  title: string;
  /** Formatos y límites, en una o dos frases. */
  hint: string;
  accept: string;
  files: readonly File[];
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  invalid?: boolean;
};

/**
 * Zona para elegir o soltar archivos (extensión FB-17). El `<input type="file">`
 * cubre toda la zona, así que clic, teclado y arrastre son los del navegador.
 * No valida ni envía: el consumidor decide con `onFiles`.
 */
export function FileDropzone({
  label,
  title,
  hint,
  accept,
  files,
  onFiles,
  multiple,
  disabled,
  invalid,
}: FileDropzoneProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const size = formatBytes(files.reduce((sum, file) => sum + file.size, 0));
  return (
    <div
      className="kd-dropzone"
      data-dragging={dragging || undefined}
      data-invalid={invalid || undefined}
    >
      <Icon icon={UploadCloud} size="large" />
      <p className="kd-dropzone-title" role="status">
        {files.length === 0
          ? title
          : files.length === 1
            ? `${files[0].name} · ${size}`
            : `${files.length} archivos · ${size}`}
      </p>
      <p className="kd-dropzone-hint" id={id}>
        {hint}
      </p>
      <input
        type="file"
        aria-label={label}
        aria-describedby={id}
        aria-invalid={invalid || undefined}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onDragEnter={() => setDragging(true)}
        onDragLeave={() => setDragging(false)}
        onDrop={() => setDragging(false)}
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          // Vaciar el control permite volver a elegir el mismo archivo.
          event.target.value = "";
          setDragging(false);
          if (chosen.length) onFiles(chosen);
        }}
      />
    </div>
  );
}
