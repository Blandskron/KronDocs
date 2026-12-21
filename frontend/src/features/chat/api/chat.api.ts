import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";
export const MAX_CHAT_DOCUMENTS = 12;
export const MAX_CHAT_QUESTION = 4096;

export function questionError(question: string) {
  if (question.includes("\0"))
    return "Elimina los caracteres nulos de la pregunta.";
  if (Array.from(question.trim()).length > MAX_CHAT_QUESTION)
    return `La pregunta admite hasta ${MAX_CHAT_QUESTION} caracteres.`;
  return "";
}

interface SourceDto {
  page?: number | null;
  section?: string | null;
  chunk_index?: number | null;
  rrf_score?: number | null;
  document_id?: string;
  chunk_id?: string;
  content?: string;
  score?: number;
  filename?: string | null;
}
interface ChatAskResponseDto {
  answer?: string;
  sources?: SourceDto[];
  provider_status?: string;
}
function normalizeSource(source: SourceDto = {}) {
  return {
    documentId: source.document_id || "",
    chunkId: source.chunk_id,
    content: source.content || "",
    score: Number(source.score || 0),
    filename: source.filename || null,
    page: source.page ?? null,
    section: source.section ?? null,
    chunkIndex: source.chunk_index ?? null,
    rrfScore: source.rrf_score ?? null,
  };
}

function normalizeChatAskResponse(payload: ChatAskResponseDto = {}) {
  if (typeof payload.answer !== "string" || !payload.answer.trim()) {
    throw new Error("El chat no devolvió una respuesta. Vuelve a intentarlo.");
  }
  return {
    answer: payload.answer,
    sources: Array.isArray(payload.sources)
      ? payload.sources.map(normalizeSource)
      : [],
    providerStatus: payload.provider_status || "ok",
  };
}

export function askExistingDocuments(
  apiClient: MaybeClient,
  {
    question,
    sessionId,
    documentIds = [],
  }: { question: string; sessionId?: string; documentIds?: string[] },
) {
  const error = questionError(question);
  if (error || !question.trim())
    throw new Error(error || "Escribe una pregunta.");
  const ids = [...new Set(documentIds)];
  if (ids.length > MAX_CHAT_DOCUMENTS)
    throw new Error(`Selecciona hasta ${MAX_CHAT_DOCUMENTS} documentos.`);
  return requireClient(apiClient)<
    Parameters<typeof normalizeChatAskResponse>[0]
  >("/api/v1/chat/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question: question.trim(),
      session_id: sessionId,
      document_ids: ids,
    }),
  }).then(normalizeChatAskResponse);
}
