import {
  analyzeAgentRun,
  cancelAgentRun,
  exportAgentRunContent,
  exportAgentRunPdf,
  getAgentHealth,
  getAgentRun,
  getAgentQuota,
  listAgentRunAudit,
  listAgentRuns,
  listAgentTemplates,
  resumeAgentApproval,
  retryAgentRun,
  startAgentRun,
} from "@/features/agents/api/agents.api.ts";
import type {
  AgentAuditEvent,
  AgentCapabilities,
  AgentQuotaSnapshot,
  AgentRun,
  AgentRunAnalysis,
  AgentTemplate,
  ChatExecutionMode,
} from "@/features/agents/types.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { downloadExport } from "@/features/document-export/api/document-export.api.ts";
import { savePdf } from "@/features/document-export/download-pdf.ts";
import { useEffect, useRef, useState } from "react";

export function useAgentExecution(
  agentClient: MaybeClient,
  exportClient: MaybeClient,
  scope: string,
) {
  const [agentCapabilities, setAgentCapabilities] =
    useState<AgentCapabilities | null>(null);
  const [agentTemplates, setAgentTemplates] = useState<AgentTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] =
    useState<string>("research_general");
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [agentQuota, setAgentQuota] = useState<AgentQuotaSnapshot | null>(null);
  const [executionMode, setExecutionMode] = useState<ChatExecutionMode>("chat");
  const [activeAgentRun, setActiveAgentRun] = useState<AgentRun | null>(null);
  const [agentAnalysis, setAgentAnalysis] = useState<AgentRunAnalysis | null>(
    null,
  );
  const [agentAuditEvents, setAgentAuditEvents] = useState<AgentAuditEvent[]>(
    [],
  );
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  const epoch = useRef(Symbol());
  const operation = useRef<{ snapshot: string; key: string } | null>(null);
  const busy = useRef(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setAgentCapabilities(null);
    setAgentTemplates([]);
    setSelectedTemplateId("research_general");
    setAgentQuota(null);
    setAgentRuns([]);
    setExecutionMode("chat");
    setAgentBusy(false);
    setActiveAgentRun(null);
    setAgentAnalysis(null);
    setAgentAuditEvents([]);
    setAgentError(null);
    return () => {
      epoch.current = Symbol();
      operation.current = null;
      busy.current = false;
    };
  }, [scope]);

  useEffect(() => {
    if (!agentClient) return;
    const controller = new AbortController();
    const { signal } = controller;

    setHistoryLoading(true);
    setHistoryFailed(false);
    getAgentHealth(agentClient, { signal })
      .then((caps) => {
        if (signal.aborted || !caps?.agents_enabled) return;
        setAgentCapabilities(caps);
        return Promise.allSettled([
          listAgentTemplates(agentClient, { signal }),
          listAgentRuns(agentClient, 10, { signal }),
          getAgentQuota(agentClient, { signal }),
        ]).then(([tplRes, runsRes, quotaRes]) => {
          if (signal.aborted) return;
          if (tplRes.status === "fulfilled") {
            setAgentTemplates(tplRes.value.templates);
          }
          if (runsRes.status === "fulfilled") {
            setAgentRuns(runsRes.value.items);
          } else {
            setHistoryFailed(true);
          }
          if (quotaRes.status === "fulfilled") {
            setAgentQuota(quotaRes.value);
          }
        });
      })
      .catch(() => {
        // Optional AgentOrchestrator offline or disabled: keep Mode 1 intact.
      })
      .finally(() => {
        if (!signal.aborted) setHistoryLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [agentClient, scope, reload]);

  async function perform(action: (live: () => boolean) => Promise<void>) {
    if (!agentClient || busy.current) return;
    const ticket = Symbol();
    epoch.current = ticket;
    const live = () => ticket === epoch.current;
    busy.current = true;
    setAgentBusy(true);
    setAgentError(null);
    try {
      await action(live);
    } catch (error) {
      if (live())
        setAgentError(
          error instanceof Error
            ? error.message
            : "No se pudo completar la operación del agente.",
        );
    } finally {
      if (live()) {
        busy.current = false;
        setAgentBusy(false);
      }
    }
  }

  function showRun(run: AgentRun) {
    setActiveAgentRun(run);
    setAgentAnalysis(null);
    setAgentAuditEvents([]);
    setAgentRuns((prev) =>
      [run, ...prev.filter((item) => item.run_id !== run.run_id)].slice(0, 10),
    );
  }

  useEffect(() => {
    if (!activeAgentRun || !agentClient) return;
    const controller = new AbortController();
    const { signal } = controller;
    let current = true;
    listAgentRunAudit(agentClient, activeAgentRun.run_id, { signal })
      .then((res) => {
        if (current && res.run_id === activeAgentRun.run_id)
          setAgentAuditEvents(res.events);
      })
      .catch(() => {});
    getAgentQuota(agentClient, { signal })
      .then((quota) => {
        if (current) setAgentQuota(quota);
      })
      .catch(() => {});
    return () => {
      current = false;
      controller.abort();
    };
  }, [agentClient, activeAgentRun]);

  function startRun({
    goal,
    selectedDocumentIds,
    onSuccess,
  }: {
    goal: string;
    selectedDocumentIds: string[];
    onSuccess?: () => void;
  }) {
    const trimmed = goal.trim();
    if (
      trimmed.length < 3 ||
      trimmed.length > 4000 ||
      selectedDocumentIds.length > 25
    ) {
      setAgentError(
        "Escribe un objetivo de 3 a 4000 caracteres y selecciona hasta 25 documentos.",
      );
      return;
    }
    return perform(async (live) => {
      const input = {
        mode:
          executionMode === "code_mode"
            ? ("code_mode" as const)
            : ("agent" as const),
        goal: trimmed,
        document_ids: selectedDocumentIds,
        template_id: selectedTemplateId,
        enable_code_mode: executionMode === "code_mode",
      };
      const snapshot = JSON.stringify(input);
      if (operation.current?.snapshot !== snapshot)
        operation.current = { snapshot, key: crypto.randomUUID() };
      const run = await startAgentRun(agentClient, {
        ...input,
        idempotency_key: operation.current.key,
      });
      if (!live()) return;
      operation.current = null;
      showRun(run);
      onSuccess?.();
    });
  }

  function updateRun(runId: string, request: () => Promise<AgentRun>) {
    return perform(async (live) => {
      const updated = await request();
      if (updated.run_id !== runId)
        throw new Error(
          "La respuesta no corresponde a la ejecución seleccionada.",
        );
      if (live()) showRun(updated);
    });
  }

  function handleAgentCancel(runId: string) {
    return updateRun(runId, () => cancelAgentRun(agentClient, runId));
  }

  function handleAgentDecision(
    runId: string,
    approvalId: string,
    decision: "approve" | "reject",
    comment: string,
  ) {
    return updateRun(runId, () =>
      resumeAgentApproval(agentClient, runId, {
        approval_id: approvalId,
        decision,
        comment,
      }),
    );
  }

  function saveText(
    runId: string,
    format: "markdown" | "csv",
    content: string,
  ) {
    const blob = new Blob([content], {
      type:
        format === "csv"
          ? "text/csv;charset=utf-8"
          : "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${runId}.${format === "csv" ? "csv" : "md"}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function handleAgentExport(runId: string, format: "markdown" | "csv") {
    return perform(async (live) => {
      const content = await exportAgentRunContent(agentClient, runId, format);
      if (live()) saveText(runId, format, content);
    });
  }

  function handleAgentAnalyze(runId: string) {
    return perform(async (live) => {
      const result = await analyzeAgentRun(agentClient, runId);
      if (result.run_id !== runId)
        throw new Error("El análisis no corresponde a esta ejecución.");
      if (live()) setAgentAnalysis(result);
    });
  }

  function handleAgentExportPdf(runId: string) {
    return perform(async (live) => {
      const result = await exportAgentRunPdf(agentClient, runId);
      if (!live()) return;
      if (result.export_id) {
        const file = await downloadExport(
          exportClient,
          result.export_id,
          undefined,
        );
        await savePdf(file, "informe-agente.pdf", live);
      } else if (result.fallback_markdown) {
        saveText(runId, "markdown", result.fallback_markdown);
        setAgentError(
          "El PDF no está disponible. Se descargó el informe en Markdown.",
        );
      } else throw new Error("No se recibió un PDF válido.");
    });
  }

  function handleAgentRetry(runId: string) {
    return perform(async (live) => {
      const retried = await retryAgentRun(agentClient, runId);
      if (live()) showRun(retried);
    });
  }

  function selectRun(run: AgentRun) {
    return updateRun(run.run_id, () => getAgentRun(agentClient, run.run_id));
  }

  function dismissRun() {
    setActiveAgentRun(null);
    setAgentAnalysis(null);
    setAgentAuditEvents([]);
    setAgentError(null);
  }

  return {
    historyLoading,
    historyFailed,
    reloadHistory: () => setReload((n) => n + 1),
    agentCapabilities,
    agentTemplates,
    selectedTemplateId,
    setSelectedTemplateId,
    agentRuns,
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
  };
}
