import type { Folder as FolderItem } from "@/entities/document/model/types.ts";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import { Folder } from "lucide-react";

function folderDetail({ documentCount, updatedAt, visibility }: FolderItem) {
  return [
    `${documentCount} ${documentCount === 1 ? "archivo" : "archivos"}`,
    updatedAt && formatDate(updatedAt),
    visibility === "company" && "Compartida con la empresa",
    visibility === "area" && "Compartida por área",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Carpeta como botón: la abre en la biblioteca o la elige como destino. */
export function FolderTile({
  folder,
  selected,
  disabled,
  onSelect,
}: {
  folder: FolderItem;
  /** Solo donde la carpeta queda marcada tras elegirla. */
  selected?: boolean;
  disabled?: boolean;
  onSelect: (folder: FolderItem) => void;
}) {
  return (
    <button
      className="folder-tile"
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelect(folder)}
    >
      <Icon icon={Folder} />
      <span>
        <strong>{folder.name}</strong>
        <small>{folderDetail(folder)}</small>
      </span>
    </button>
  );
}
