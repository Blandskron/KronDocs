import {
  BATCH_ACCEPT,
  describeBatchReason,
  describeBatchSelectionProblem,
} from "@/features/documents/lib/upload-policy.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";
import { FileDropzone } from "@/shared/ui/FileDropzone.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Progress } from "@/shared/ui/kds/Progress.tsx";
import { FileArchive } from "lucide-react";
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
    <Card
      className="batch-import"
      aria-labelledby="markdown-batch-heading"
      aria-busy={busy}
    >
      <div className="application-heading">
        <span className="application-icon" aria-hidden="true">
          <Icon icon={FileArchive} />
        </span>
        <div>
          <h2 id="markdown-batch-heading">Importar Markdown / ZIP</h2>
          <p>
            Trae notas de Obsidian, Logseq o repositorios de documentación. Las
            repetidas se reutilizan.
          </p>
        </div>
      </div>

      {canUpload ? (
        <form onSubmit={handleImport} className="batch-import-form">
          <FileDropzone
            label="Seleccionar archivo ZIP o notas Markdown"
            title="Arrastra un ZIP o tus notas, o haz clic para elegirlos"
            hint="Un ZIP de hasta 25 MiB o hasta 100 notas .md o .txt de 5 MiB cada una."
            accept={BATCH_ACCEPT}
            files={files}
            multiple
            disabled={busy}
            invalid={Boolean(selectionProblem)}
            onFiles={(chosen) => {
              setFiles(chosen);
              setError(null);
              setSummary(null);
            }}
          />
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={files.length === 0 || Boolean(selectionProblem)}
          >
            {busy ? "Importando…" : "Importar lote"}
          </Button>
        </form>
      ) : (
        <InlineAlert status="info">
          Necesitas el permiso «Subir documentos» para importar lotes.
        </InlineAlert>
      )}

      {busy && (
        <>
          <p role="status">
            Importando e indexando el lote. Puede tardar unos minutos.
          </p>
          <Progress label="Importación del lote" />
        </>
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
            <ul className="batch-import-issues">
              {issues.map((item) => (
                <li key={`${item.status}:${item.path_rel}`}>
                  <code>{item.path_rel}</code>:{" "}
                  {describeBatchReason(item.reason)}
                </li>
              ))}
            </ul>
          )}
        </InlineAlert>
      )}
    </Card>
  );
}
