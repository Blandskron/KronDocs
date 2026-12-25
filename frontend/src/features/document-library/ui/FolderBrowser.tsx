import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Inset } from "@/shared/ui/kds/Card.tsx";
import { Folder, X } from "lucide-react";
import type { useDocumentLibrary } from "../hooks/useDocumentLibrary.ts";
import { FolderTile } from "./FolderTile.tsx";
import { LibraryPagination } from "./LibraryPagination.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

/** Carpetas raíz y, si hay una abierta, su cabecera. */
export function FolderBrowser({
  library,
}: {
  library: ReturnType<typeof useDocumentLibrary>;
}) {
  const { folders, selectedFolder } = library;
  const page = library.pages.folders;
  return (
    <section className="library-section">
      <SectionHeading
        title="Carpetas raíz"
        count={`${folders.length} carpetas cargadas`}
      />
      {folders.length > 0 && (
        <div className="library-folders">
          {folders.map((folder) => (
            <FolderTile
              key={folder.folderId}
              folder={folder}
              selected={selectedFolder?.folderId === folder.folderId}
              onSelect={library.openFolder}
            />
          ))}
        </div>
      )}
      {!page.loading && !page.error && folders.length === 0 && (
        <EmptyState
          as="div"
          headingLevel="h3"
          icon={Folder}
          title="Aún no tienes carpetas creadas."
          description="Crea una con «Nueva Carpeta» para organizar tus documentos."
        />
      )}
      <LibraryPagination
        page={page}
        label="carpetas cargadas"
        onLoadMore={() => library.loadMore("folders")}
      />
      {selectedFolder && (
        <Inset layout="row">
          <span>
            <strong>{selectedFolder.name}</strong> ·{" "}
            {library.folderDocuments.length} documentos cargados
          </span>
          <Button variant="ghost" onClick={library.closeFolder}>
            <Icon icon={X} size="compact" />
            Cerrar carpeta
          </Button>
        </Inset>
      )}
    </section>
  );
}
