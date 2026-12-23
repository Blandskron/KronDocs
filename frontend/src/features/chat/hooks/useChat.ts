import type {
  Conversation,
  Message,
} from "@/entities/conversation/model/types.ts";
import type { DocumentItem } from "@/entities/document/model/types.ts";
import type { TransferJournal } from "@/features/transfers/tracked-transfer.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useEffect, useRef, useState } from "react";
interface ChatOptions {
  chatClient: MaybeClient;
  documentClient: MaybeClient;
  activeConversation: Conversation;
  addMessage: (message: Message) => void;
  setSelectedDocuments: (documents: DocumentItem[]) => void;
  selectedFile: File | null;
  clearSelectedFile: () => void;
  transfers: TransferJournal;
}

import {
  createAssistantMessage,
  createUserMessage,
} from "@/entities/message/model/message.factory";
import {
  askExistingDocuments,
  MAX_CHAT_DOCUMENTS,
  questionError,
} from "@/features/chat/api/chat.api";
import { useDocumentQuestionFlow } from "./useDocumentQuestionFlow";

function assistantErrorMessage(
  error: { message?: string },
  action = "completar la solicitud",
) {
  const reason = error?.message ? ` ${error.message}` : "";
  return `Lo siento, ahora no puedo ${action}.${reason} Revisa la configuración del proveedor de IA y vuelve a intentarlo.`;
}

function providerStatusMessage(status?: string): string | null {
  if (status === "not_configured") {
    return "El proveedor de IA no está configurado. Pide a un administrador que lo revise en Configuración IA.";
  }
  if (status === "auth_error") {
    return "El proveedor de IA rechazó la credencial. Revisa o reemplaza la credencial en Configuración IA.";
  }
  if (status === "rate_limited") {
    return "Se alcanzó el límite temporal de consultas. Espera unos segundos y vuelve a intentarlo.";
  }
  if (status === "embedding_unavailable")
    return "No se pudo consultar el índice documental. Vuelve a intentarlo en unos instantes.";
  return null;
}

export function useChat({
  chatClient,
  documentClient,
  activeConversation,
  addMessage,
  setSelectedDocuments,
  selectedFile,
  clearSelectedFile,
  transfers,
}: ChatOptions) {
  const [question, setQuestion] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [chatClient, activeConversation?.id],
  );
  const documentQuestionFlow = useDocumentQuestionFlow({
    documentClient,
    conversationId: activeConversation?.id,
    clearSelectedFile,
    transfers,
  });

  function selectedDocumentIds(extraDocuments: DocumentItem[] = []) {
    const ids = [
      ...(activeConversation?.selectedDocuments || []).map(
        (document) => document.documentId,
      ),
      ...extraDocuments.map((document) => document.documentId),
    ];
    return [...new Set(ids.filter(Boolean))];
  }

  function attachDocumentsToConversation(documents: DocumentItem[]) {
    if (!documents.length || !setSelectedDocuments) return;
    setSelectedDocuments([
      ...(activeConversation?.selectedDocuments || []),
      ...documents,
    ]);
  }

  async function askExisting(
    cleanQuestion: string,
    extraDocuments: DocumentItem[] = [],
  ) {
    if (!activeConversation?.id) return;
    const version = generation.current;
    const payload = await askExistingDocuments(chatClient, {
      question: cleanQuestion,
      sessionId: activeConversation.id,
      documentIds: selectedDocumentIds(extraDocuments),
    });

    if (version !== generation.current) return;
    const friendly = providerStatusMessage(payload.providerStatus);
    addMessage(
      createAssistantMessage(friendly || payload.answer, payload.sources || []),
    );
  }

  async function uploadAndAsk(cleanQuestion: string) {
    const version = generation.current;
    const document = await documentQuestionFlow.uploadAndWait(selectedFile!);
    if (version !== generation.current) return;
    attachDocumentsToConversation([document]);
    await askExisting(cleanQuestion, [document]);
  }

  async function uploadOnly() {
    if (!selectedFile || isBusy) return;
    if (selectedDocumentIds().length >= MAX_CHAT_DOCUMENTS) {
      addMessage(
        createAssistantMessage(
          `Ya hay ${MAX_CHAT_DOCUMENTS} documentos. Quita uno antes de adjuntar otro.`,
        ),
      );
      return;
    }
    const version = generation.current;

    setIsBusy(true);

    try {
      const document = await documentQuestionFlow.uploadAndWait(selectedFile!);
      if (version !== generation.current) return;
      attachDocumentsToConversation([document]);
      addMessage(
        createAssistantMessage(
          `Documento procesado: ${document.filename}. Ya puedes preguntarme sobre su contenido.`,
        ),
      );
    } catch (caughtError) {
      if (version !== generation.current) return;
      const error = toError(caughtError);
      addMessage(
        createAssistantMessage(
          assistantErrorMessage(error, "procesar el documento"),
        ),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function submit() {
    const cleanQuestion = question.trim();
    if (!cleanQuestion || isBusy || questionError(cleanQuestion)) return;
    if (
      selectedDocumentIds().length + (selectedFile ? 1 : 0) >
      MAX_CHAT_DOCUMENTS
    ) {
      addMessage(
        createAssistantMessage(
          `Selecciona hasta ${MAX_CHAT_DOCUMENTS} documentos, incluido el adjunto.`,
        ),
      );
      return;
    }
    const version = generation.current;

    const userText = selectedFile
      ? `${cleanQuestion}\n\nAdjunto: ${selectedFile.name}`
      : cleanQuestion;
    setQuestion("");
    addMessage(createUserMessage(userText));
    setIsBusy(true);

    try {
      if (selectedFile) {
        await uploadAndAsk(cleanQuestion);
      } else {
        await askExisting(cleanQuestion);
      }
    } catch (caughtError) {
      const error = toError(caughtError);
      if (version === generation.current)
        addMessage(createAssistantMessage(assistantErrorMessage(error)));
    } finally {
      setIsBusy(false);
    }
  }

  function resetComposer() {
    setQuestion("");
    clearSelectedFile();
  }

  return {
    question,
    setQuestion,
    isBusy,
    submit,
    uploadOnly,
    resetComposer,
  };
}
