import {
  BATCH_ACCEPT,
  describeBatchReason,
  describeBatchSelectionProblem,
} from "@/features/documents/lib/upload-policy.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";
import { Button } from "@/shared/components/Button/Button.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { FileArchive, Upload } from "lucide-react";
import { useState } from "react";

export interface MarkdownBatchItem {
  path_rel: string;
  status: "created" | "reused" | "rejected" | "failed" | string;
  document_id?: string | null;
  reason?: string | null;
}

export interface MarkdownBatchSummary {
  batch_id: string;
  created: number;
  reused: number;
  rejected: number;
  failed?: number;
  items: MarkdownBatchItem[];
}

export function importMarkdownBatchFiles(
  documentClient: MaybeClient,
  files: File[],
) {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }
  formData.append("process", "true");
  return requireClient(documentClient)<MarkdownBatchSummary>(
    "/api/v1/documents/import-batch",
    {
      method: "POST",
      body: formData,
    },
  );
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

export function describeBatchSummary(summary: MarkdownBatchSummary) {
  const failed = summary.failed ?? 0;
  const parts = [
    plural(summary.created, "documento importado", "documentos importados"),
    plural(summary.reused, "ya existía", "ya existían"),
  ];
  if (summary.rejected)
    parts.push(plural(summary.rejected, "rechazado", "rechazados"));
  if (failed) parts.push(plural(failed, "sin indexar", "sin indexar"));
  return parts.join(" · ");
}

export function MarkdownBatchImportCard({
  documentClient,
  canUpload = true,
}: {
  documentClient: MaybeClient;
  canUpload?: boolean;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<MarkdownBatchSummary | null>(null);
  // Cambiar la clave vacía el selector nativo tras importar.
  const [inputKey, setInputKey] = useState(0);
  const selectionProblem = files.length
    ? describeBatchSelectionProblem(files)
    : null;
  const issues = summary?.items.filter(
    (item) => item.status === "rejected" || item.status === "failed",
  );

  async function handleImport(event: React.FormEvent) {
    event.preventDefault();
    if (!files.length || busy || selectionProblem) return;
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const result = await importMarkdownBatchFiles(documentClient, files);
      setSummary(result);
      setFiles([]);
      setInputKey((key) => key + 1);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo completar la importación por lote.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="application-row ui-batch-card"
      aria-labelledby="markdown-batch-heading"
      aria-busy={busy}
    >
      <div className="ui-batch-card-header">
        <FileArchive size={22} aria-hidden="true" />
        <span>
          <strong id="markdown-batch-heading">Importar Markdown / ZIP</strong>
          <small id="markdown-batch-help">
            Un ZIP de hasta 25 MiB o hasta 100 notas .md o .txt de 5 MiB cada
            una (Obsidian, Logseq o repositorios de documentación). Las notas
            repetidas se reutilizan.
          </small>
        </span>
      </div>

      {canUpload ? (
        <form onSubmit={handleImport} className="ui-toolbar-row">
          <input
            key={inputKey}
            type="file"
            accept={BATCH_ACCEPT}
            multiple
            aria-label="Seleccionar archivo ZIP o notas Markdown"
            aria-describedby="markdown-batch-help"
            aria-invalid={selectionProblem ? true : undefined}
            onChange={(event) => {
              setFiles(Array.from(event.target.files || []));
              setError(null);
            }}
            disabled={busy}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={busy || files.length === 0 || Boolean(selectionProblem)}
          >
            <Upload size={15} aria-hidden="true" />
            {busy ? "Importando…" : "Importar lote"}
          </Button>
        </form>
      ) : (
        <InlineAlert status="info">
          Necesitas el permiso «Subir documentos» para importar lotes.
        </InlineAlert>
      )}

      {busy && (
        <p role="status" className="settings-ai-meta">
          Importando e indexando el lote. Puede tardar unos minutos.
        </p>
      )}

      {(selectionProblem || error) && (
        <InlineAlert status="error" urgent>
          {selectionProblem || error}
        </InlineAlert>
      )}

      {summary && (
        <InlineAlert
          status={issues?.length ? "warning" : "success"}
          title="Importación terminada"
        >
          <p>{describeBatchSummary(summary)}.</p>
          {issues && issues.length > 0 && (
            <ul className="ui-batch-issues">
              {issues.map((item) => (
                <li key={`${item.status}:${item.path_rel}`}>
                  <span className="ui-batch-path">{item.path_rel}</span>:{" "}
                  {describeBatchReason(item.reason)}
                </li>
              ))}
            </ul>
          )}
        </InlineAlert>
      )}
    </section>
  );
}
