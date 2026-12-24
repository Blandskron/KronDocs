import type { Message } from "@/entities/conversation/model/types.ts";
import { FileDown, MessageSquare, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { useConversationsContext } from "@/app/providers/ConversationsProvider.tsx";
import { AgentHistoryList } from "@/features/agents/components/AgentHistoryList.tsx";
import { AgentModeSelector } from "@/features/agents/components/AgentModeSelector.tsx";
import { AgentRunPanel } from "@/features/agents/components/AgentRunPanel.tsx";
import { useAgentExecution } from "@/features/agents/hooks/useAgentExecution.ts";
import { useChat } from "@/features/chat/hooks/useChat.ts";
import { ExportHistory } from "@/features/document-export/ExportHistory.tsx";
import { useExports } from "@/features/document-export/useExports.ts";
import { useDocumentUpload } from "@/features/documents/hooks/useDocumentUpload.ts";
import { useTransfers } from "@/features/transfers/hooks/useTransfers.ts";
import { TransferModal } from "@/shared/components/TransferModal/TransferModal.tsx";
import { TransferWarning } from "@/shared/components/TransferModal/TransferWarning.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { useScrollToBottom } from "@/shared/hooks/useScrollToBottom.ts";
import { ChatComposer } from "@/widgets/ChatComposer/ChatComposer.tsx";
import { ChatMessages } from "@/widgets/ChatMessages/ChatMessages.tsx";

export function ChatPage() {
  const {
    agentClient,
    chatClient,

    documentClient,
    documentExportClient,
    documentTransferClient,

    storageScope,
  } = useAuthContext();
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [exportsOpen, setExportsOpen] = useState(false);
  const {
    agentCapabilities,
    agentTemplates,
    selectedTemplateId,
    setSelectedTemplateId,
    agentRuns,
    historyLoading: agentHistoryLoading,
    historyFailed,
    reloadHistory,
    agentQuota,
    executionMode,
    setExecutionMode,
    activeAgentRun,
    agentAnalysis,
    agentAuditEvents,
    agentBusy,
    agentError,
    startRun,
    handleAgentCancel,
    handleAgentDecision,
    handleAgentExport,
    handleAgentAnalyze,
    handleAgentExportPdf,
    handleAgentRetry,
    selectRun,
    dismissRun,
  } = useAgentExecution(agentClient, documentExportClient, storageScope);

  const transfers = useTransfers(documentTransferClient, {
    visible: transfersOpen,
  });
  const {
    activeConversation,
    conversations,
    addMessage,
    historyError,
    historyLoading,
    loadOlderMessages,
    newChatCount,
    retryFailedLoad,
    setSelectedDocuments,
    syncError,
  } = useConversationsContext();

  const documentUpload = useDocumentUpload();
  const chat = useChat({
    chatClient,
    documentClient,
    activeConversation,
    addMessage,
    setSelectedDocuments,
    selectedFile: documentUpload.selectedFile,
    clearSelectedFile: documentUpload.clearSelectedFile,
    transfers,
  });

  const isStarterState =
    !activeConversation?.historyBefore &&
    (!activeConversation?.messages?.length ||
      (activeConversation.messages.length === 1 &&
        activeConversation.messages[0]?.role === "assistant" &&
        (activeConversation.messages[0].content?.startsWith("Soy KronDocs.") ||
          activeConversation.messages[0].content?.startsWith(
            "Soy Blandskron Documental.",
          ))));
  const latestMessage = activeConversation?.messages?.at(-1);
  const messagesRef = useScrollToBottom({
    conversationId: activeConversation.id,
    message: latestMessage,
    busy: chat.isBusy,
    enabled: !isStarterState,
  });

  // «Nuevo chat» vive en la barra lateral: aquí solo se descarta el borrador.
  const { resetComposer } = chat;
  const seenNewChat = useRef(newChatCount);
  useEffect(() => {
    if (seenNewChat.current === newChatCount) return;
    seenNewChat.current = newChatCount;
    resetComposer();
  }, [newChatCount, resetComposer]);
  useEffect(() => retryFailedLoad(), [retryFailedLoad]);

  const pdfExports = useExports(
    documentExportClient,
    JSON.stringify([storageScope, activeConversation?.id]),
  );
  useEffect(() => {
    setExportsOpen(false);
  }, [pdfExports.controller]);
  function closeExports() {
    pdfExports.controller.cancelPending();
    setExportsOpen(false);
  }
  function handleExportMessagePdf(message: Message, index: number) {
    if (
      !message?.content ||
      message.role !== "assistant" ||
      !activeConversation
    )
      return;
    const question = [...(activeConversation.messages || [])]
      .slice(0, index)
      .reverse()
      .find((item) => item.role === "user");
    return pdfExports.controller.exportMessage(message.id || `local-${index}`, {
      conversationId: activeConversation.id,
      messageId: message.id,
      title: activeConversation.title || "Respuesta documental",
      question: question?.content || "",
      answer: message.content,
      sources: message.sources || [],
      metadata: { exported_from: "chat", source_message_index: index },
    });
  }

  async function handleComposerSubmit() {
    if (executionMode === "chat" || !agentCapabilities?.agents_enabled) {
      return chat.submit();
    }
    const selectedDocumentIds = (
      activeConversation?.selectedDocuments || []
    ).map((doc) => doc.documentId);
    await startRun({
      goal: chat.question,
      selectedDocumentIds,
      onSuccess: () => chat.setQuestion(""),
    });
  }

  return (
    <>
      <ExportHistory
        isOpen={exportsOpen}
        onClose={closeExports}
        exports={pdfExports}
      />
      <main
        id="main-content"
        tabIndex={-1}
        className={`chat blandskron-screen ${isStarterState ? "starter-state" : ""}`.trim()}
      >
        <header className="chat-local-header">
          <div className="chat-header-title">
            <MessageSquare size={17} aria-hidden="true" />
            <span>
              {isStarterState
                ? "Chat documental"
                : activeConversation?.title || "Conversación"}
            </span>
          </div>
          <Button
            className="export-history-trigger"
            onClick={() => {
              setExportsOpen(true);
              pdfExports.controller.refresh();
            }}
          >
            <Icon icon={FileDown} size="compact" />
            Mis PDFs
          </Button>
          <AgentModeSelector
            mode={executionMode}
            capabilities={agentCapabilities}
            templates={agentTemplates}
            selectedTemplateId={selectedTemplateId}
            onModeChange={setExecutionMode}
            onTemplateChange={setSelectedTemplateId}
          />
          {activeConversation?.selectedDocuments?.length > 0 && (
            <div className="selected-documents-chip">
              <span>
                {activeConversation.selectedDocuments
                  .map((doc) => doc.filename)
                  .join(", ")}
              </span>
              <button
                onClick={() => setSelectedDocuments([])}
                aria-label="Quitar documentos seleccionados"
              >
                <X size={13} />
              </button>
            </div>
          )}
        </header>

        <ChatMessages
          onPrompt={chat.setQuestion}
          conversations={conversations}
          messages={activeConversation?.messages || []}
          hasOlderMessages={Boolean(activeConversation?.historyBefore)}
          historyError={historyError}
          historyLoading={historyLoading}
          onLoadOlderMessages={loadOlderMessages}
          onExportMessagePdf={handleExportMessagePdf}
          pdfExportState={pdfExports}
          isBusy={chat.isBusy}
          syncError={syncError}
          messagesRef={messagesRef}
        />
        {pdfExports.busyKey && (
          <Button
            className="chat-cancel-pdf"
            onClick={pdfExports.controller.cancelPending}
          >
            Cancelar PDF
          </Button>
        )}

        {agentCapabilities?.agents_enabled && (
          <AgentHistoryList
            key={storageScope}
            busy={agentBusy}
            loading={agentHistoryLoading}
            failed={historyFailed}
            onRetry={reloadHistory}
            runs={agentRuns}
            activeRunId={activeAgentRun?.run_id ?? null}
            onSelectRun={selectRun}
          />
        )}

        <AgentRunPanel
          key={
            activeAgentRun?.pending_approval?.approval_id ??
            activeAgentRun?.run_id
          }
          run={activeAgentRun}
          quota={agentQuota}
          analysis={agentAnalysis}
          auditEvents={agentAuditEvents}
          busy={agentBusy}
          error={agentError}
          onCancel={handleAgentCancel}
          onRetry={handleAgentRetry}
          onExport={handleAgentExport}
          onExportPdf={handleAgentExportPdf}
          onAnalyze={handleAgentAnalyze}
          onDecision={handleAgentDecision}
          onDismiss={dismissRun}
        />

        <ChatComposer
          fileInputRef={documentUpload.fileInputRef}
          isBusy={chat.isBusy || agentBusy}
          onClearFile={documentUpload.clearSelectedFile}
          onFileChange={documentUpload.handleFileChange}
          onOpenFilePicker={documentUpload.openFilePicker}
          onQuestionChange={chat.setQuestion}
          onSubmit={handleComposerSubmit}
          onUploadOnly={chat.uploadOnly}
          question={chat.question}
          selectedFile={documentUpload.selectedFile}
          isStarterState={isStarterState}
          onDictate={(transcript) =>
            chat.setQuestion((prev) => prev + (prev ? " " : "") + transcript)
          }
        />

        <TransferWarning
          warning={transfers.warning}
          onDismiss={transfers.dismissWarning}
          onOpenHistory={() => setTransfersOpen(true)}
        />
        <TransferModal
          error={transfers.error}
          notice={transfers.notice}
          isClearing={transfers.isClearing}
          hasMore={transfers.hasMore}
          onLoadMore={transfers.loadMore}
          onRefresh={transfers.refreshTransfers}
          isLoading={transfers.isLoading}
          isOpen={transfersOpen}
          onClearHistory={transfers.clearHistory}
          onClose={() => setTransfersOpen(false)}
          transfers={transfers.transfers}
        />
      </main>
    </>
  );
}
