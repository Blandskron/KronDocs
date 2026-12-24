import { appRoutes } from "@/app/router/routes.ts";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import {
  Bell,
  Check,
  Clock,
  FileText,
  Folder,
  Send,
  Star,
  type LucideIcon,
} from "lucide-react";

type LibraryTab = {
  label: string;
  icon: LucideIcon;
  route: string;
  recent?: boolean;
};

const TABS: LibraryTab[] = [
  { label: "Todos", icon: FileText, route: appRoutes.documents },
  {
    label: "Actualizados recientemente",
    icon: Clock,
    route: appRoutes.documents,
    recent: true,
  },
  {
    label: "Asignados a mí",
    icon: Check,
    route: appRoutes.documentAssignments,
  },
  { label: "Gestionados", icon: Send, route: appRoutes.documentManaged },
  {
    label: "Notificaciones",
    icon: Bell,
    route: appRoutes.documentNotifications,
  },
  { label: "Carpetas", icon: Folder, route: appRoutes.documentFolders },
  { label: "Favoritos", icon: Star, route: appRoutes.documentFavorites },
];

/** Vistas de la biblioteca. «Recientes» comparte ruta con «Todos». */
export function LibraryTabs({
  activeView,
  showRecent,
  onSelect,
}: {
  activeView: string;
  showRecent: boolean;
  onSelect: (route: string, recent: boolean) => void;
}) {
  return (
    <nav className="library-tabs" aria-label="Vistas de documentos">
      {TABS.map((tab) => {
        const recent = Boolean(tab.recent);
        const current =
          tab.route === activeView &&
          (tab.route !== appRoutes.documents || recent === showRecent);
        return (
          <button
            key={tab.label}
            type="button"
            aria-current={current ? "page" : undefined}
            onClick={() => onSelect(tab.route, recent)}
          >
            <Icon icon={tab.icon} size="compact" />
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
