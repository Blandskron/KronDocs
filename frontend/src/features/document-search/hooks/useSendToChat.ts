import type { DocumentItem } from "@/entities/document/model/types.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useEffect, useRef } from "react";
import { buildChatSelection } from "../api/document-search.api.ts";

type Selection = Awaited<ReturnType<typeof buildChatSelection>>["documents"];

/** Confirma el documento con el servidor y lo entrega a la conversación activa. */
export function useSendToChat({
  client,
  conversationId,
  view,
  onSelected,
  onError,
}: {
  client: MaybeClient;
  conversationId?: string;
  /** Vista actual: al cambiar, se descarta la confirmación en curso. */
  view: string;
  onSelected: (documents: Selection, document: DocumentItem) => void;
  /** Recibe "" al empezar y el mensaje si la acción falla. */
  onError: (message: string) => void;
}) {
  const version = useRef(0);
  useEffect(
    () => () => {
      version.current += 1;
    },
    [client, conversationId, view],
  );

  return async function sendToChat(document: DocumentItem) {
    if (!conversationId) {
      onError("Abre una conversación antes de enviar el documento.");
      return;
    }
    const request = ++version.current;
    onError("");
    try {
      const selection = await buildChatSelection(client, {
        documentIds: [document.documentId],
        sessionId: conversationId,
      });
      if (request !== version.current) return;
      if (
        selection.documents[0]?.documentId !== document.documentId ||
        selection.sessionId !== conversationId
      )
        throw new Error(
          "No se pudo confirmar la selección. Vuelve a intentarlo.",
        );
      onSelected(selection.documents, document);
    } catch (caught) {
      if (request === version.current) onError(toError(caught).message);
    }
  };
}
