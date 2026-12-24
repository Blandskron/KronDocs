import type { DocumentItem } from "@/entities/document/model/types.ts";
import { ActionMenu } from "@/shared/ui/ActionMenu.tsx";
import { IconButton } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import {
  Download,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderInput,
  MessageSquare,
  Send,
  Star,
  Trash2,
} from "lucide-react";

type DocumentAction = (document: DocumentItem) => void;

export interface DocumentResultCardProps {
  document: DocumentItem;
  isFavorite?: boolean;
  folderName?: string;
  onDelete: DocumentAction;
  onAssign: DocumentAction;
  onDownload: DocumentAction;
  onMoveToFolder: DocumentAction;
  onPreview: DocumentAction;
  onSendToChat: DocumentAction;
  onToggleFavorite: DocumentAction;
  permissions?: { download?: boolean; delete?: boolean; assign?: boolean };
}

export function DocumentResultCard({
  document,
  isFavorite,
  folderName,
  onDelete,
  onAssign,
  onDownload,
  onMoveToFolder,
  onPreview,
  onSendToChat,
  onToggleFavorite,
  permissions = {},
}: DocumentResultCardProps) {
  const processed = document.status === "PROCESSED";
  const chunks = document.chunkCount ?? 0;
  const details = [
    document.size_bytes
      ? formatBytes(document.size_bytes)
      : `${chunks} ${chunks === 1 ? "fragmento" : "fragmentos"}`,
    document.updatedAt ? formatDate(document.updatedAt) : "Reciente",
    folderName,
  ].filter(Boolean);

  return (
    <Card as="article" className="document-card">
      <span
        className="document-card-type"
        data-pdf={/\.pdf$/i.test(document.filename) || undefined}
      >
        <Icon icon={fileIcon(document.filename)} />
      </span>
      <div className="document-card-body">
        <h3 title={document.filename}>
          {isFavorite && <Icon icon={Star} size="compact" label="Favorito" />}
          <span>{document.filename}</span>
        </h3>
        {document.snippet && <p>{document.snippet}</p>}
        <small>{details.join(" · ")}</small>
      </div>
      <div className="document-card-actions">
        <IconButton
          variant="ghost"
          aria-label={`Vista rápida de ${document.filename}`}
          title="Vista rápida"
          onClick={() => onPreview(document)}
        >
          <Icon icon={Eye} />
        </IconButton>
        <ActionMenu
          label={`Acciones de ${document.filename}`}
          items={[
            {
              id: "favorite",
              label: isFavorite ? "Quitar de favoritos" : "Favorito",
              icon: Star,
              onSelect: () => onToggleFavorite(document),
            },
            {
              id: "download",
              label: "Descargar",
              icon: Download,
              disabled: permissions.download === false,
              onSelect: () => onDownload(document),
            },
            {
              id: "move",
              label: "Mover a carpeta",
              icon: FolderInput,
              onSelect: () => onMoveToFolder(document),
            },
            {
              id: "assign",
              label: "Asignar",
              icon: Send,
              disabled: !permissions.assign,
              onSelect: () => onAssign(document),
            },
            {
              id: "chat",
              label: processed
                ? "Enviar al chat"
                : "Enviar al chat (sin procesar)",
              icon: MessageSquare,
              disabled: !processed,
              onSelect: () => onSendToChat(document),
            },
            {
              id: "delete",
              label: "Eliminar",
              icon: Trash2,
              danger: true,
              disabled: permissions.delete === false,
              onSelect: () => onDelete(document),
            },
          ]}
        />
      </div>
    </Card>
  );
}

function fileIcon(filename: string) {
  if (/\.(xlsx?|csv)$/i.test(filename)) return FileSpreadsheet;
  if (/\.(zip|rar|7z|tar|gz)$/i.test(filename)) return FileArchive;
  return FileText;
}

function formatBytes(bytes: number) {
  const units = ["Bytes", "KB", "MB", "GB"];
  const unit = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  return `${parseFloat((bytes / 1024 ** unit).toFixed(1))} ${units[unit]}`;
}
