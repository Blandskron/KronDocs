import { runDocumentUpload } from "@/features/transfers/document-transfer-flows.ts";
import type { TransferJournal } from "@/features/transfers/tracked-transfer.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useRef, useState } from "react";
import { waitForDocumentProcessed } from "../api/document-status.poller.ts";
import { uploadDocument } from "../api/document.api.ts";
import { isDocumentProcessed } from "../lib/document-status.ts";

export type LibraryUpload = {
  status: "idle" | "uploading" | "done" | "error";
  filename: string;
  error: string;
};

const IDLE: LibraryUpload = { status: "idle", filename: "", error: "" };

/** Carga a la biblioteca. Sigue en curso aunque se cierre el diálogo. */
export function useLibraryUpload({
  client,
  transfers,
  onUploaded,
}: {
  client: MaybeClient;
  transfers: TransferJournal;
  /** Refresca la biblioteca; gestiona sus propios errores. */
  onUploaded: () => unknown;
}) {
  const [state, setState] = useState(IDLE);
  const busy = useRef(false);

  /** `true` si el documento quedó disponible. */
  async function start(file: File) {
    if (busy.current) return false;
    busy.current = true;
    const filename = file.name;
    setState({ status: "uploading", filename, error: "" });
    try {
      await runDocumentUpload({
        transfers,
        file,
        upload: () => uploadDocument(client, { file }),
        poll: (id) => waitForDocumentProcessed(client, id),
        isProcessed: isDocumentProcessed,
      });
      setState({ status: "done", filename, error: "" });
      onUploaded();
      return true;
    } catch (caught) {
      setState({ status: "error", filename, error: toError(caught).message });
      return false;
    } finally {
      busy.current = false;
    }
  }

  return {
    ...state,
    start,
    reset: () => {
      if (!busy.current) setState(IDLE);
    },
  };
}
