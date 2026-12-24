import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Inset } from "@/shared/ui/kds/Card.tsx";
import { Dialog, DialogBody, DialogHeader } from "@/shared/ui/kds/Dialog.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getGoogleDriveImport,
  listGoogleDriveImportFiles,
  listGoogleDriveImports,
} from "./api/google-drive-import.api.ts";
import { driveStatus } from "./drive-status.ts";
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
  const { items, files, selected, busy, error } = state;
  return (
    <Dialog
      size="wide"
      onClose={close}
      aria-labelledby="drive-history-title"
      className="drive-history-dialog"
    >
      <DialogHeader
        titleId="drive-history-title"
        eyebrow="Google Drive"
        title="Historial de Drive"
        closeLabel="Cerrar historial"
        onClose={close}
      />
      <DialogBody>
        <p className="dialog-note">
          Historial propio, compartido entre tus espacios de trabajo. Cerrar
          esta ventana solo detiene la consulta.
        </p>
        {error && (
          <InlineAlert
            status="error"
            urgent
            action={
              <Button disabled={busy} onClick={() => retry.current?.()}>
                Reintentar consulta
              </Button>
            }
          >
            {error}
          </InlineAlert>
        )}
        <div className="record">
          <p className="record-body" role="status">
            {busy
              ? "Consultando historial…"
              : !items.length && !error
                ? "Aún no hay importaciones de Drive."
                : items.length === 1
                  ? "1 importación cargada"
                  : `${items.length} importaciones cargadas`}
          </p>
          <Button onClick={() => load("imports")} disabled={busy}>
            Actualizar historial
          </Button>
        </div>
        <ul className="record-list">
          {items.map((row) => (
            <li key={row.importId}>
              <ImportRow
                row={row}
                selected={selected?.importId === row.importId}
                onSelect={() => load("files", false, row)}
              />
              {selected?.importId === row.importId && (
                <ImportDetail
                  row={selected}
                  files={files}
                  idle={!busy && !error}
                  onMore={
                    state.filesCursor ? () => load("files", true) : undefined
                  }
                  busy={busy}
                />
              )}
            </li>
          ))}
        </ul>
        {state.nextCursor && (
          <Button disabled={busy} onClick={() => load("imports", true)}>
            Cargar más importaciones
          </Button>
        )}
      </DialogBody>
    </Dialog>
  );
}

function ImportRow({
  row,
  selected,
  onSelect,
}: {
  row: DriveImport;
  selected: boolean;
  onSelect: () => void;
}) {
  const name = row.createdAt ? formatDate(row.createdAt) : row.importId;
  return (
    <div className="record">
      <div className="record-body">
        <strong>{name}</strong>
        <small>
          {row.processedFiles ?? 0} de {row.totalFiles ?? 0} archivos
        </small>
      </div>
      <DriveStatus status={row.status} />
      <Button
        aria-expanded={selected}
        aria-label={`Ver archivos de ${name}`}
        onClick={onSelect}
      >
        Ver archivos
      </Button>
    </div>
  );
}

function ImportDetail({
  row,
  files,
  idle,
  busy,
  onMore,
}: {
  row: DriveImport;
  files: DriveImportFile[];
  /** Sin consulta en curso ni error: el recuento es definitivo. */
  idle: boolean;
  busy: boolean;
  onMore?: () => void;
}) {
  const purged = row.status === "PURGED";
  return (
    <Inset role="region" aria-label="Archivos de la importación">
      <small className="dialog-note">
        Operación: {row.operationId || "anterior al diario"}
      </small>
      {row.status === "REVIEW_REQUIRED" && (
        <InlineAlert status="warning" urgent title="Resultado incierto">
          Revisa los documentos existentes. No repitas la carga hasta confirmar
          su resultado.
        </InlineAlert>
      )}
      {purged && (
        <p>
          Detalles compactados por retención. Se conservan los marcadores para
          evitar cargas repetidas.
        </p>
      )}
      {!purged && idle && (
        <p role="status">
          {files.length
            ? `${files.length} ${files.length === 1 ? "archivo cargado" : "archivos cargados"}`
            : "La importación aún no tiene archivos registrados."}
        </p>
      )}
      <ul className="record-list">
        {files.map((file) => (
          <li key={file.importFileId}>
            <ImportedFile file={file} />
          </li>
        ))}
      </ul>
      {onMore && (
        <Button disabled={busy} onClick={onMore}>
          Cargar más archivos
        </Button>
      )}
    </Inset>
  );
}

function ImportedFile({ file }: { file: DriveImportFile }) {
  const processing = file.metadata.document_status;
  const folder = file.metadata.folder_association as
    { status?: string } | undefined;
  return (
    <div className="record">
      <div className="record-body">
        <strong>{file.filename || file.googleFileId}</strong>
        {file.documentId && <small>Documento: {file.documentId}</small>}
        {typeof processing === "string" && (
          <small>Procesamiento: {driveStatus(processing).label}</small>
        )}
        {folder?.status === "FAILED" && (
          <small data-error role="alert">
            El documento se conservó, pero no pudo asociarse a la carpeta.
          </small>
        )}
        {file.errorMessage && <small data-error>{file.errorMessage}</small>}
      </div>
      <DriveStatus status={file.status} />
    </div>
  );
}

function DriveStatus({ status }: { status: string }) {
  const { label, variant } = driveStatus(status);
  return <Badge variant={variant}>{label}</Badge>;
}
