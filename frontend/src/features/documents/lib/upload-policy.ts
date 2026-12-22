/**
 * Límites de ingesta que aplica RagDocsEmbedding (`app/shared/constants.py` y
 * `import_markdown_batch.py`). Se comprueban antes de enviar para no subir
 * 20 MiB solo para recibir un rechazo.
 */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".xlsx",
  ".pptx",
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".png",
  ".jpg",
  ".jpeg",
  ".tif",
  ".tiff",
] as const;
export const DOCUMENT_ACCEPT = DOCUMENT_EXTENSIONS.join(",");

export const MAX_BATCH_FILES = 100;
export const MAX_BATCH_ENTRY_BYTES = 5 * 1024 * 1024;
export const MAX_BATCH_ARCHIVE_BYTES = 25 * 1024 * 1024;
export const BATCH_EXTENSIONS = [".md", ".markdown", ".txt"] as const;
export const BATCH_ACCEPT = [".zip", ...BATCH_EXTENSIONS].join(",");

type FileLike = Pick<File, "name" | "size">;

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

function formatMiB(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MiB`;
}

/** Devuelve un mensaje para la persona o `null` si el archivo se puede subir. */
export function describeDocumentUploadProblem(file: FileLike): string | null {
  if (
    !(DOCUMENT_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))
  )
    return `«${file.name}» no es un formato admitido. Usa PDF, Word, Excel, PowerPoint, texto, Markdown, CSV o una imagen PNG, JPG o TIFF.`;
  if (file.size === 0) return `«${file.name}» está vacío.`;
  if (file.size > MAX_DOCUMENT_BYTES)
    return `«${file.name}» supera el máximo de ${formatMiB(MAX_DOCUMENT_BYTES)} por documento.`;
  return null;
}

/** Valida una selección de lote antes de enviarla; `null` si es válida. */
export function describeBatchSelectionProblem(
  files: FileLike[],
): string | null {
  if (files.length === 0) return "Selecciona un archivo ZIP o notas Markdown.";
  const archives = files.filter((file) => extensionOf(file.name) === ".zip");
  if (archives.length > 0) {
    if (files.length > 1)
      return "Importa un único archivo ZIP, o bien notas sueltas sin ZIP.";
    return archives[0].size > MAX_BATCH_ARCHIVE_BYTES
      ? `El ZIP supera el máximo de ${formatMiB(MAX_BATCH_ARCHIVE_BYTES)}.`
      : null;
  }
  if (files.length > MAX_BATCH_FILES)
    return `Selecciona como máximo ${MAX_BATCH_FILES} notas por lote.`;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_BATCH_ARCHIVE_BYTES)
    return `El lote supera el máximo de ${formatMiB(MAX_BATCH_ARCHIVE_BYTES)}. Divídelo en partes.`;
  return null;
}

const BATCH_REASONS: Record<string, string> = {
  PATH_TRAVERSAL: "ruta no permitida",
  SYMLINK_REJECTED: "enlace simbólico",
  MAX_FILES_EXCEEDED: `supera ${MAX_BATCH_FILES} archivos`,
  ZIP_BOMB_RATIO: "compresión sospechosa",
  ZIP_BOMB_SIZE: "el ZIP descomprimido supera 20 MiB",
  UNSUPPORTED_EXTENSION: "formato no admitido",
  FILE_TOO_LARGE: `supera ${formatMiB(MAX_BATCH_ENTRY_BYTES)}`,
  INVALID_ZIP: "el ZIP está dañado",
  EXTRACTION_FAILED: "sin texto que indexar",
  PROCESSING_FAILED: "no se pudo indexar; reintenta más tarde",
};

export function describeBatchReason(reason?: string | null) {
  return (reason && BATCH_REASONS[reason]) || "no se pudo importar";
}
