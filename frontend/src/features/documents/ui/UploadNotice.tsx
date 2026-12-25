import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import type { useLibraryUpload } from "../hooks/useLibraryUpload.ts";

/** Estado de una carga cuando su diálogo ya está cerrado. */
export function UploadNotice({
  upload,
  onOpen,
}: {
  upload: ReturnType<typeof useLibraryUpload>;
  onOpen: () => void;
}) {
  const { status, filename, error } = upload;
  if (status === "idle") return null;
  if (status === "uploading")
    return (
      <InlineAlert
        action={
          <Button variant="ghost" onClick={onOpen}>
            Ver carga
          </Button>
        }
      >
        Subiendo e indexando «{filename}»…
      </InlineAlert>
    );
  return (
    <InlineAlert
      status={status === "done" ? "success" : "error"}
      urgent={status === "error"}
      action={
        <Button variant="ghost" onClick={upload.reset}>
          Cerrar aviso
        </Button>
      }
    >
      {status === "done" ? `«${filename}» ya está en tu biblioteca.` : error}
    </InlineAlert>
  );
}
