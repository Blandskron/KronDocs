import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Dialog } from "@/shared/ui/kds/Dialog.tsx";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getGoogleDriveImport,
  listGoogleDriveImportFiles,
  listGoogleDriveImports,
} from "./api/google-drive-import.api.ts";
import type { DriveImport, DriveImportFile } from "./types.ts";

interface State {
  items: DriveImport[];
  nextCursor: string | null;
  files: DriveImportFile[];
  filesCursor: string | null;
  selected: DriveImport | null;
  busy: boolean;
  error: string;
}
const initial = (): State => ({
  items: [],
  nextCursor: null,
  files: [],
  filesCursor: null,
  selected: null,
  busy: false,
  error: "",
});

export function DriveHistory({
  client,
  scope,
}: {
  client: MaybeClient;
  scope: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Historial de Drive</Button>
      {open && (
        <HistoryDialog
          key={scope}
          client={client}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function HistoryDialog({
  client,
  onClose,
}: {
  client: MaybeClient;
  onClose: () => void;
}) {
  const retry = useRef<(() => void) | null>(null);
  const request = useRef<AbortController | null>(null),
    epoch = useRef(0),
    stateRef = useRef<State>(initial());
  const [state, setState] = useState(initial);
  stateRef.current = state;
  const stop = useCallback(() => {
    epoch.current++;
    request.current?.abort();
    request.current = null;
  }, []);
  function close() {
    stop();
    onClose();
  }
  const load = useCallback(
    async (
      kind: "files" | "imports",
      more = false,
      record: DriveImport | null = null,
    ) => {
      // Serialized reads avoid repeated paging clicks; selecting another row cancels its predecessor.
      if (request.current && more) return;
      stop();
      const generation = epoch.current,
        abort = new AbortController();
      request.current = abort;
      const previous = stateRef.current;
      retry.current = () => {
        void load(kind, more, record);
      };
      setState((value) => ({
        ...value,
        busy: true,
        error: "",
        ...(kind === "files" && !more
          ? { files: [], filesCursor: null, selected: record }
          : {}),
      }));
      try {
        if (kind === "imports") {
          const cursor = more ? previous.nextCursor : null;
          const page = await listGoogleDriveImports(client, {
            cursor,
            signal: abort.signal,
          });
          if (generation !== epoch.current) return;
          if (page.nextCursor && page.nextCursor === cursor)
            throw new Error(
              "El historial no avanzó. Actualiza para continuar.",
            );
          const rows = more ? [...previous.items, ...page.items] : page.items;
          setState((value) => ({
            ...value,
            items: [
              ...new Map(rows.map((row) => [row.importId, row])).values(),
            ],
            nextCursor: page.nextCursor,
            ...(!more ? { files: [], filesCursor: null, selected: null } : {}),
          }));
        } else {
          const selected = more
            ? previous.selected
            : await getGoogleDriveImport(
                client,
                record!.importId,
                abort.signal,
              );
          if (generation !== epoch.current || !selected) return;
          const cursor = more ? previous.filesCursor : null;
          const page = await listGoogleDriveImportFiles(
            client,
            selected!.importId,
            { cursor, signal: abort.signal },
          );
          if (generation !== epoch.current) return;
          if (page.nextCursor && page.nextCursor === cursor)
            throw new Error(
              "Los archivos no avanzaron. Actualiza para continuar.",
            );
          const rows = more ? [...previous.files, ...page.items] : page.items;
          setState((value) => ({
            ...value,
            selected,
            files: [
              ...new Map(rows.map((row) => [row.importFileId, row])).values(),
            ],
            filesCursor: page.nextCursor,
            items: value.items.map((row) =>
              row.importId === selected!.importId ? selected : row,
            ),
          }));
        }
      } catch (caughtError) {
        const error = toError(caughtError);
        if (generation === epoch.current)
          setState((value) => ({ ...value, error: error.message }));
      } finally {
        if (generation === epoch.current) {
          request.current = null;
          setState((value) => ({ ...value, busy: false }));
        }
      }
    },
    [client, stop],
  );
  // Dialog abre el modal y devuelve el foco; aquí solo se carga y se cancela la consulta.
  useEffect(() => {
    load("imports");
    return stop;
  }, [load, stop]);
  return (
    <Dialog
      onClose={close}
      aria-labelledby="drive-history-title"
      className="drive-history-dialog"
    >
      <h2 id="drive-history-title">Historial de Drive</h2>
      <p>
        Historial propio, compartido entre tus espacios de trabajo. Cerrar esta
        ventana solo detiene la consulta.
      </p>
      <div className="drive-history-actions">
        <Button onClick={close} autoFocus>
          Cerrar historial
        </Button>
        <Button onClick={() => load("imports")} disabled={state.busy}>
          Actualizar historial
        </Button>
      </div>
      {state.error && (
        <div>
          <p role="alert">{state.error}</p>
          <Button disabled={state.busy} onClick={() => retry.current?.()}>
            Reintentar consulta
          </Button>
        </div>
      )}
      <p role="status">
        {state.busy
          ? "Consultando historial…"
          : !state.items.length && !state.error
            ? "Aún no hay importaciones de Drive."
            : `${state.items.length} importaciones cargadas`}
      </p>
      <ul>
        {state.items.map((row) => (
          <li key={row.importId}>
            <Button
              variant="ghost"
              onClick={() => load("files", false, row)}
              aria-pressed={state.selected?.importId === row.importId}
            >
              {row.createdAt
                ? new Date(row.createdAt).toLocaleString()
                : row.importId}{" "}
              · {row.status} · {row.processedFiles ?? 0}/{row.totalFiles ?? 0}{" "}
              archivos
            </Button>
          </li>
        ))}
      </ul>
      {state.nextCursor && (
        <Button disabled={state.busy} onClick={() => load("imports", true)}>
          Cargar más importaciones
        </Button>
      )}
      {state.selected && (
        <section aria-label="Archivos de la importación">
          <h3>Archivos de la importación</h3>
          <p>
            Estado: {state.selected.status}. Operación:{" "}
            {state.selected.operationId || "anterior al diario"}.
          </p>
          {state.selected.status === "REVIEW_REQUIRED" && (
            <p role="alert">
              Resultado incierto: revisa los documentos existentes. No repitas
              la carga hasta confirmar su resultado.
            </p>
          )}
          {state.selected.status === "PURGED" && (
            <p>
              Detalles compactados por retención. Se conservan los marcadores
              para evitar cargas repetidas.
            </p>
          )}
          {state.selected.status !== "PURGED" &&
            !state.busy &&
            !state.error && (
              <p role="status">
                {state.files.length
                  ? `${state.files.length} archivos cargados`
                  : "La importación aún no tiene archivos registrados."}
              </p>
            )}
          <ul>
            {state.files.map((file) => (
              <li key={file.importFileId} style={{ overflowWrap: "anywhere" }}>
                <strong>{file.filename || file.googleFileId}</strong>:{" "}
                {file.status}
                {file.documentId && (
                  <span> · Documento: {file.documentId}</span>
                )}
                {typeof file.metadata.document_status === "string" && (
                  <span> · Procesamiento: {file.metadata.document_status}</span>
                )}
                {(
                  file.metadata.folder_association as
                    { status?: string } | undefined
                )?.status === "FAILED" && (
                  <p role="alert">
                    El documento se conservó, pero no pudo asociarse a la
                    carpeta.
                  </p>
                )}
                {file.errorMessage && <p>{file.errorMessage}</p>}
              </li>
            ))}
          </ul>
          {state.filesCursor && (
            <Button disabled={state.busy} onClick={() => load("files", true)}>
              Cargar más archivos
            </Button>
          )}
        </section>
      )}
    </Dialog>
  );
}
