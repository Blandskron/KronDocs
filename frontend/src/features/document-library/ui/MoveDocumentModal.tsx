import type {
  DocumentItem,
  Folder as FolderItem,
} from "@/entities/document/model/types.ts";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { useRef, useState } from "react";
import type { LibraryPage } from "../library-controller.ts";
import { FolderTile } from "./FolderTile.tsx";
import { LibraryPagination } from "./LibraryPagination.tsx";

export function MoveDocumentModal({
  document,
  folders,
  page,
  error,
  onLoadMore,
  onClose,
  onMove,
}: {
  document: DocumentItem;
  folders: FolderItem[];
  page: LibraryPage<FolderItem>;
  error: string;
  onLoadMore: () => void;
  onClose: () => void;
  /** `true` si se movió: entonces el diálogo se cierra. */
  onMove: (folderId: string | null) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function move(folderId: string | null) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (await onMove(folderId)) onClose();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      size="medium"
      aria-labelledby="move-document-title"
      aria-busy={busy}
      onClose={onClose}
    >
      <DialogHeader
        titleId="move-document-title"
        eyebrow="Mover documento"
        title={document.filename}
        onClose={onClose}
      />
      <DialogBody>
        {/* El fallo de la lista ya lo muestra la paginación. */}
        {error && error !== page.error && (
          <InlineAlert status="error" urgent>
            {error}
          </InlineAlert>
        )}
        {folders.map((folder) => (
          <FolderTile
            key={folder.folderId}
            folder={folder}
            disabled={busy}
            onSelect={() => move(folder.folderId)}
          />
        ))}
        {!folders.length && !page.loading && !page.error && (
          <p>No tienes carpetas raíz creadas.</p>
        )}
        <LibraryPagination
          page={page}
          label="carpetas raíz cargadas"
          onLoadMore={onLoadMore}
        />
      </DialogBody>
      <DialogFooter>
        <Button disabled={busy} onClick={() => move(null)}>
          Sacar de carpetas
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </DialogFooter>
    </Dialog>
  );
}
