import type { PageProps } from "@/app/router/useAppRouter.ts";
import type {
  DocumentItem,
  Folder as FolderItem,
} from "@/entities/document/model/types.ts";
import {
  hasTenantPermission,
  isTenantAdmin,
} from "@/entities/auth/model/auth.user.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { useConversationsContext } from "@/app/providers/ConversationsProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import { useAssignments } from "@/features/document-access/hooks/useAssignments.ts";
import { useDocumentActions } from "@/features/document-access/hooks/useDocumentActions.ts";
import { AssignDocumentModal } from "@/features/document-access/ui/AssignDocumentModal.tsx";
import { AssignmentWorkflowList } from "@/features/document-access/ui/AssignmentWorkflow.tsx";
import { DocumentPreviewModal } from "@/features/document-access/ui/DocumentPreviewModal.tsx";
import { NotificationList } from "@/features/document-access/ui/NotificationList.tsx";
import { useDocumentLibrary } from "@/features/document-library/hooks/useDocumentLibrary.ts";
import { CreateFolderDialog } from "@/features/document-library/ui/CreateFolderDialog.tsx";
import { FolderBrowser } from "@/features/document-library/ui/FolderBrowser.tsx";
import { LibraryPagination } from "@/features/document-library/ui/LibraryPagination.tsx";
import { LibraryTabs } from "@/features/document-library/ui/LibraryTabs.tsx";
import { MoveDocumentModal } from "@/features/document-library/ui/MoveDocumentModal.tsx";
import { SectionHeading } from "@/features/document-library/ui/SectionHeading.tsx";
import { useDocumentSearch } from "@/features/document-search/hooks/useDocumentSearch.ts";
import { useSendToChat } from "@/features/document-search/hooks/useSendToChat.ts";
import { DocumentResultCard } from "@/features/document-search/ui/DocumentResultCard.tsx";
import { DocumentSearchBar } from "@/features/document-search/ui/DocumentSearchBar.tsx";
import { useLibraryUpload } from "@/features/documents/hooks/useLibraryUpload.ts";
import { UploadDialog } from "@/features/documents/ui/UploadDialog.tsx";
import { UploadNotice } from "@/features/documents/ui/UploadNotice.tsx";
import { GoogleDriveImportModal } from "@/features/google-drive-import/GoogleDriveImportModal.tsx";
import { useDriveForm } from "@/features/google-drive-import/useDriveForm.ts";
import { useTransfers } from "@/features/transfers/hooks/useTransfers.ts";
import { ConfirmModal } from "@/shared/components/ConfirmModal/ConfirmModal.tsx";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { TransferModal } from "@/shared/components/TransferModal/TransferModal.tsx";
import { TransferWarning } from "@/shared/components/TransferModal/TransferWarning.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Pagination } from "@/shared/ui/kds/Pagination.tsx";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/ui/SegmentedControl.tsx";
import { Stat, StatGroup } from "@/shared/ui/Stat.tsx";
import {
  ArrowUpDown,
  Cloud,
  FileSearch,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import "@/shared/styles/extensions/library.css";

type ViewMode = "grid" | "list";

/** Diálogo abierto: solo puede haber uno. */
type OpenDialog =
  | { kind: "transfers" | "folder" | "drive" | "upload" }
  | { kind: "delete" | "move" | "assign"; document: DocumentItem };

const VIEW_MODES = [
  { value: "grid", label: "Vista cuadrícula", icon: LayoutGrid },
  { value: "list", label: "Vista lista", icon: List },
] as const satisfies ReadonlyArray<SegmentedOption<ViewMode>>;

export function DocumentSearchPage({
  activeView = appRoutes.documents,
  onNavigate,
}: PageProps & { activeView?: string }) {
  const {
    currentUser,
    documentAccessClient,
    documentLibraryClient,
    documentSearchClient,
    documentTransferClient,
    documentClient,
    googleDriveImportClient,
    profileSessionKey,
    workspaceControlClient,
  } = useAuthContext();
  const { activeConversation, addMessage, setSelectedDocuments } =
    useConversationsContext();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [actionError, setActionError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [showRecent, setShowRecent] = useState(false);

  const can = (permission: string) =>
    isTenantAdmin(currentUser) || hasTenantPermission(currentUser, permission);
  const canAssign = can("assign_documents");
  const canDownload = can("download_documents");

  const search = useDocumentSearch(documentSearchClient);
  const library = useDocumentLibrary(documentLibraryClient, search.documents);
  const transfers = useTransfers(documentTransferClient, {
    visible: dialog?.kind === "transfers",
  });
  const actions = useDocumentActions({
    client: documentAccessClient,
    transfers,
    onError: setActionError,
  });
  const workflow = useAssignments({
    client: documentAccessClient,
    workspaceClient: workspaceControlClient,
    canAssign,
    onError: setActionError,
  });
  const { assigned, managed, notifications } = workflow;
  const upload = useLibraryUpload({
    client: documentClient,
    transfers,
    onUploaded: refresh,
  });
  const drive = useDriveForm({
    client: googleDriveImportClient,
    scope: profileSessionKey,
    destination: {
      folderId: library.selectedFolder?.folderId || null,
      metadata: { imported_from_ui: true },
    },
    onImported: async (current) => {
      closeDialog();
      await search.runSearch();
      if (current()) await library.refreshLibrary();
    },
  });
  const sendToChat = useSendToChat({
    client: documentSearchClient,
    conversationId: activeConversation?.id,
    view: activeView,
    onError: setActionError,
    onSelected: (documents, { filename }) => {
      const content = `Documento seleccionado: ${filename}. Ya puedes pedirme que lo analice.`;
      setSelectedDocuments(documents);
      if (!activeConversation?.messages?.some((m) => m.content === content))
        addMessage({ role: "assistant", content, sources: [] });
      onNavigate?.(appRoutes.chat);
    },
  });

  const closeFolder = library.closeFolder;
  useEffect(() => {
    if (activeView !== appRoutes.documentFolders) closeFolder();
  }, [activeView, closeFolder]);

  async function refresh() {
    await search.runSearch();
    await library.refreshLibrary();
  }

  function openDialog(next: OpenDialog) {
    setActionError("");
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
  }

  async function confirmDelete(document: DocumentItem) {
    setDeleting(true);
    try {
      if (!(await actions.remove(document))) return;
      closeDialog();
      await refresh();
    } finally {
      setDeleting(false);
    }
  }

  const isFoldersView = activeView === appRoutes.documentFolders;
  const isFavoritesView = activeView === appRoutes.documentFavorites;
  const isAssignmentsView = activeView === appRoutes.documentAssignments;
  const isManagedView = activeView === appRoutes.documentManaged;
  const isNotificationsView = activeView === appRoutes.documentNotifications;
  const isSearchView = activeView === appRoutes.documents && !showRecent;
  const activeDocuments = isFavoritesView
    ? library.favoriteDocuments
    : isFoldersView && library.selectedFolder
      ? library.folderDocuments
      : showRecent
        ? library.recentDocuments
        : search.documents;

  const documentPageKey = isFavoritesView
    ? "favorites"
    : isFoldersView
      ? "content"
      : showRecent
        ? "recent"
        : null;
  const displayedDocumentCount = isAssignmentsView
    ? assigned.items.length
    : isManagedView
      ? managed.items.length
      : isNotificationsView || (isFoldersView && !library.selectedFolder)
        ? 0
        : activeDocuments.length;

  const nextSearchOffset = search.offset + search.limit;
  // El índice de búsqueda no pagina más allá de 10 000 resultados.
  const searchCapped =
    nextSearchOffset > 10000 && nextSearchOffset < search.total;

  const combinedError =
    (isSearchView ? search.error : "") ||
    (dialog?.kind !== "drive" && drive.error) ||
    actionError ||
    (isAssignmentsView && assigned.error) ||
    (isManagedView && managed.error) ||
    (isNotificationsView && notifications.error) ||
    library.error;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="document-search-page blandskron-screen"
    >
      <section className="document-search-content">
        <PageHeader
          eyebrow="KronDocs · Biblioteca"
          title="Documentos"
          description="Gestiona y organiza todos tus archivos empresariales"
          icon={<FileSearch size={20} />}
          actions={
            <div className="library-header-actions">
              {hasTenantPermission(currentUser, "use_google_drive") && (
                <Button
                  disabled={drive.connecting}
                  onClick={() => {
                    openDialog({ kind: "drive" });
                    void drive.refresh();
                  }}
                >
                  <Icon icon={Cloud} size="compact" /> Google Drive
                </Button>
              )}
              <Button
                disabled={library.isLoading}
                onClick={() =>
                  Promise.all([library.refreshLibrary(), search.runSearch()])
                }
              >
                <Icon icon={RefreshCw} size="compact" /> Actualizar biblioteca
              </Button>
              <Button onClick={() => openDialog({ kind: "transfers" })}>
                <Icon icon={ArrowUpDown} size="compact" /> Cargas y descargas
              </Button>
              <Button onClick={() => openDialog({ kind: "folder" })}>
                <Icon icon={Plus} size="compact" /> Nueva Carpeta
              </Button>
              <Button
                variant="primary"
                onClick={() => openDialog({ kind: "upload" })}
                disabled={!can("upload_documents")}
              >
                <Icon icon={Upload} size="compact" /> Subir Archivo
              </Button>
            </div>
          }
        />

        <StatGroup label="Resumen de la biblioteca">
          <Stat
            label="Recientes cargados"
            value={library.recentDocuments.length}
            hint={`${library.favoriteDocuments.length} favoritos cargados`}
          />
          <Stat
            label="Carpetas raíz cargadas"
            value={library.folders.length}
            hint="Organización personal"
          />
          <Stat
            label="Documentos en pantalla"
            value={displayedDocumentCount}
            hint="Registros cargados"
          />
          <Stat
            label="Pendientes cargados"
            value={
              assigned.items.filter((item) => item.status === "PENDING").length
            }
            hint={`${notifications.items.filter((item) => item.status === "UNREAD").length} alertas`}
          />
        </StatGroup>

        <LibraryTabs
          activeView={activeView}
          showRecent={showRecent}
          onSelect={(route, recent) => {
            if (route === appRoutes.documents) setShowRecent(recent);
            onNavigate?.(route);
          }}
        />

        {isSearchView && (
          <div className="library-controls">
            <DocumentSearchBar
              isLoading={search.isLoading}
              query={search.query}
              onQueryChange={search.setQuery}
              onSearch={search.runSearch}
            />
            <SegmentedControl
              label="Presentación de documentos"
              iconOnly
              options={VIEW_MODES}
              value={viewMode}
              onChange={setViewMode}
            />
          </div>
        )}

        {isFoldersView && <FolderBrowser library={library} />}

        {combinedError && (
          <InlineAlert status="error" urgent>
            {combinedError}
          </InlineAlert>
        )}

        {dialog?.kind !== "drive" && drive.success && (
          <InlineAlert status="success">{drive.success}</InlineAlert>
        )}
        {dialog?.kind !== "upload" && (
          <UploadNotice
            upload={upload}
            onOpen={() => openDialog({ kind: "upload" })}
          />
        )}

        {(isAssignmentsView || isManagedView) && (
          <AssignmentWorkflowList
            key={activeView}
            assignments={isAssignmentsView ? assigned.items : managed.items}
            pagination={isAssignmentsView ? assigned : managed}
            mode={isAssignmentsView ? "assigned" : "managed"}
            onAction={workflow.act}
            onDownload={(assignment) =>
              actions.download({
                documentId: assignment.documentId,
                filename: `documento-${assignment.documentId}`,
                status: "PROCESSED",
              })
            }
          />
        )}

        {isNotificationsView && (
          <NotificationList
            notifications={notifications.items}
            page={notifications}
            readingId={workflow.readingId}
            onRead={workflow.read}
          />
        )}

        {(!isFoldersView || library.selectedFolder) &&
          !isAssignmentsView &&
          !isManagedView &&
          !isNotificationsView && (
            <section className="library-section">
              <SectionHeading
                title={
                  isFavoritesView
                    ? "Favoritos"
                    : isFoldersView
                      ? library.selectedFolder?.name
                      : showRecent
                        ? "Actualizados recientemente"
                        : "Todos los Documentos"
                }
                count={`${activeDocuments.length} documentos cargados`}
              />

              {activeDocuments.length > 0 && (
                <div className="library-results" data-layout={viewMode}>
                  {activeDocuments.map((document) => (
                    <DocumentResultCard
                      key={document.documentId}
                      document={document}
                      isFavorite={library.favoriteIds.has(document.documentId)}
                      folderName={
                        isFoldersView ? library.selectedFolder?.name : undefined
                      }
                      onDelete={(target) =>
                        openDialog({ kind: "delete", document: target })
                      }
                      onAssign={(target) =>
                        openDialog({ kind: "assign", document: target })
                      }
                      onDownload={actions.download}
                      onMoveToFolder={(target) =>
                        openDialog({ kind: "move", document: target })
                      }
                      onPreview={actions.openPreview}
                      onSendToChat={sendToChat}
                      onToggleFavorite={library.toggleFavorite}
                      permissions={{
                        assign: canAssign,
                        delete: can("manage_documents"),
                        download: canDownload,
                      }}
                    />
                  ))}
                </div>
              )}
              {(documentPageKey || !search.error) &&
                !search.isLoading &&
                !library.isLoading &&
                (!documentPageKey || !library.pages[documentPageKey].error) &&
                activeDocuments.length === 0 && (
                  <EmptyState
                    as="div"
                    headingLevel="h3"
                    icon={FileSearch}
                    title={emptyStateText(activeView, library.selectedFolder)}
                  />
                )}
              {!documentPageKey &&
                !isFoldersView &&
                (search.error && !search.isLoading ? (
                  <div className="kd-pagination">
                    <Button onClick={() => search.goToOffset(search.offset)}>
                      Reintentar búsqueda
                    </Button>
                  </div>
                ) : (
                  <Pagination
                    label="Paginación de resultados"
                    busy={search.isLoading}
                    hasPrevious={search.offset > 0}
                    hasNext={nextSearchOffset < search.total && !searchCapped}
                    onPrevious={() =>
                      search.goToOffset(
                        Math.max(0, search.offset - search.limit),
                      )
                    }
                    onNext={() => search.goToOffset(nextSearchOffset)}
                    status={
                      search.isLoading
                        ? "Buscando documentos…"
                        : search.documents.length
                          ? `${search.offset + 1}–${search.offset + search.documents.length} de ${search.total} documentos${searchCapped ? ". Acota la búsqueda para ver más resultados." : ""}`
                          : "Sin resultados"
                    }
                  />
                ))}
              {documentPageKey && (
                <LibraryPagination
                  page={library.pages[documentPageKey]}
                  onLoadMore={() => library.loadMore(documentPageKey)}
                />
              )}
            </section>
          )}
      </section>

      <TransferWarning
        warning={transfers.warning}
        onDismiss={transfers.dismissWarning}
        onOpenHistory={() => openDialog({ kind: "transfers" })}
      />
      <TransferModal
        error={transfers.error}
        notice={transfers.notice}
        isClearing={transfers.isClearing}
        hasMore={transfers.hasMore}
        onLoadMore={transfers.loadMore}
        onRefresh={transfers.refreshTransfers}
        isLoading={transfers.isLoading}
        isOpen={dialog?.kind === "transfers"}
        onClearHistory={transfers.clearHistory}
        onClose={closeDialog}
        transfers={transfers.transfers}
      />
      {actions.preview && (
        <DocumentPreviewModal
          preview={actions.preview}
          onClose={actions.closePreview}
          onDownload={
            canDownload
              ? () =>
                  actions.preview && actions.download(actions.preview.document)
              : undefined
          }
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmModal
          isOpen
          title="Confirmar eliminación"
          message={`¿Seguro que deseas eliminar "${dialog.document.filename}"? Esta acción no se puede deshacer.`}
          error={actionError}
          busy={deleting}
          onCancel={closeDialog}
          onConfirm={() => confirmDelete(dialog.document)}
        />
      )}
      {dialog?.kind === "move" && (
        <MoveDocumentModal
          document={dialog.document}
          folders={library.folders}
          page={library.pages.folders}
          error={library.error}
          onLoadMore={() => library.loadMore("folders")}
          onClose={closeDialog}
          onMove={async (folderId) => {
            const moved = await library.moveDocument(dialog.document, folderId);
            if (moved) await search.runSearch();
            return moved;
          }}
        />
      )}
      {dialog?.kind === "assign" && (
        <AssignDocumentModal
          document={dialog.document}
          users={workflow.users}
          error={actionError}
          onClose={closeDialog}
          onAssign={(form) => workflow.assign(dialog.document, form)}
        />
      )}
      {dialog?.kind === "drive" && (
        <GoogleDriveImportModal
          drive={drive}
          onClose={() => {
            drive.cancel(false);
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "upload" && (
        <UploadDialog
          upload={upload}
          onClose={() => {
            upload.reset();
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "folder" && (
        <CreateFolderDialog
          canShareWithArea={Boolean(currentUser?.activeAreaId)}
          error={library.error}
          onClose={closeDialog}
          onCreate={async (name, visibility) => {
            const folder = await library.addFolder(
              name,
              visibility,
              currentUser?.activeAreaId,
            );
            if (!folder) return false;
            await library.openFolder(folder);
            return true;
          }}
        />
      )}
    </main>
  );
}

function emptyStateText(activeView: string, selectedFolder: FolderItem | null) {
  if (activeView === appRoutes.documentFavorites)
    return "No tienes documentos favoritos.";
  if (activeView === appRoutes.documentFolders && selectedFolder)
    return "Esta carpeta no tiene documentos.";
  return "No hay documentos para estos filtros.";
}
