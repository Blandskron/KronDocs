import type {
  DocumentItem,
  DocumentPreview,
} from "@/entities/document/model/types.ts";
import { runDocumentDownload } from "@/features/transfers/document-transfer-flows.ts";
import type { TransferJournal } from "@/features/transfers/tracked-transfer.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useEffect, useRef, useState } from "react";
import {
  deleteDocument,
  downloadDocument,
  getDocumentPreview,
} from "../api/document-access.api.ts";

/** Vista previa, descarga y eliminación de un documento de la biblioteca. */
export function useDocumentActions({
  client,
  transfers,
  onError,
}: {
  client: MaybeClient;
  transfers: TransferJournal;
  /** Recibe "" al empezar y el mensaje si la acción falla. */
  onError: (message: string) => void;
}) {
  const [preview, setPreview] = useState<
    (DocumentPreview & { document: DocumentItem }) | null
  >(null);
  const request = useRef(0);

  // La URL del blob vive lo mismo que la vista previa que la usa.
  const previewUrl = preview?.url;
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );
  useEffect(
    () => () => {
      request.current += 1;
    },
    [client],
  );

  async function openPreview(document: DocumentItem) {
    const version = ++request.current;
    onError("");
    try {
      const loaded = await getDocumentPreview(client, document);
      if (version === request.current) setPreview({ ...loaded, document });
      else URL.revokeObjectURL(loaded.url);
    } catch (caught) {
      if (version === request.current) onError(toError(caught).message);
    }
  }

  async function download(document: DocumentItem) {
    onError("");
    try {
      await runDocumentDownload({
        transfers,
        document,
        download: () => downloadDocument(client, document),
      });
    } catch (caught) {
      onError(toError(caught).message);
    }
  }

  async function remove(document: DocumentItem) {
    onError("");
    try {
      await deleteDocument(client, document.documentId);
      return true;
    } catch (caught) {
      onError(toError(caught).message);
      return false;
    }
  }

  return {
    preview,
    openPreview,
    closePreview: () => {
      request.current += 1;
      setPreview(null);
    },
    download,
    remove,
  };
}
