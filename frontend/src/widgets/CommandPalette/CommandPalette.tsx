import { appRoutes } from "@/app/router/routes.ts";
import { ModalDialog } from "@/shared/components/ModalDialog.tsx";
import { Search } from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";

export interface CommandItem {
  id: string;
  label: string;
  description: string;
  route: string;
  keywords: string;
}

export function buildCommandItems(permissions: {
  canUseChat: boolean;
  canUseIntegrations: boolean;
  canAdmin: boolean;
  canManageAiSettings: boolean;
}): CommandItem[] {
  const items: CommandItem[] = [];
  if (permissions.canUseChat) {
    items.push({
      id: "chat",
      label: "Chat documental y Agente IA",
      description: "Consultar documentos con RAG híbrido, Agente y Code Mode",
      route: appRoutes.chat,
      keywords: "chat rag agente code mode preguntas citas",
    });
  }
  items.push(
    {
      id: "documents",
      label: "Biblioteca de documentos",
      description: "Subir, buscar, organizar carpetas y previsualizar archivos",
      route: appRoutes.documents,
      keywords: "documentos biblioteca subir pdf docx xlsx pptx buscar",
    },
    {
      id: "assignments",
      label: "Asignaciones y firmas",
      description: "Revisar y aprobar documentos asignados",
      route: appRoutes.documentAssignments,
      keywords: "asignaciones firmas aprobaciones revision",
    },
    {
      id: "studio",
      label: "Knowledge Studio",
      description:
        "Informes citados, tablas de evidencia, tarjetas SM-2 y quiz",
      route: appRoutes.studio,
      keywords: "studio informes resumenes flashcards quiz grafos",
    },
    {
      id: "profile",
      label: "Mi perfil",
      description: "Datos de cuenta, avatar y seguridad",
      route: appRoutes.profile,
      keywords: "perfil cuenta avatar contraseña",
    },
  );
  if (permissions.canUseIntegrations) {
    items.push({
      id: "applications",
      label: "Aplicaciones e importación",
      description: "Google Drive OAuth PKCE y lotes ZIP/Markdown",
      route: appRoutes.applications,
      keywords: "aplicaciones drive importacion zip markdown",
    });
  }
  if (permissions.canManageAiSettings) {
    items.push({
      id: "settings-ai",
      label: "Configuración de IA",
      description: "Elegir entre Ollama local CPU o Groq cifrado",
      route: appRoutes.settingsAi,
      keywords: "ia ollama groq modelos api key proveedor",
    });
  }
  if (permissions.canAdmin) {
    items.push(
      {
        id: "admin",
        label: "Administración multiempresa",
        description: "Empresas, áreas, usuarios, grupos y permisos RBAC",
        route: appRoutes.admin,
        keywords: "admin empresas tenants usuarios grupos rbac",
      },
      {
        id: "audit",
        label: "Auditoría de seguridad",
        description: "Bitácora inmutable de cambios críticos y exportación CSV",
        route: appRoutes.auditLogs,
        keywords: "auditoria logs seguridad csv eventos",
      },
    );
  }
  return items;
}

export function CommandPalette({
  onNavigate,
  canUseChat,
  canUseIntegrations,
  canAdmin,
  canManageAiSettings,
}: {
  onNavigate: (route: string) => void;
  canUseChat: boolean;
  canUseIntegrations: boolean;
  canAdmin: boolean;
  canManageAiSettings: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allItems = useMemo(
    () =>
      buildCommandItems({
        canUseChat,
        canUseIntegrations,
        canAdmin,
        canManageAiSettings,
      }),
    [canUseChat, canUseIntegrations, canAdmin, canManageAiSettings],
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.includes(q),
    );
  }, [allItems, deferredQuery]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
        setQuery("");
        setSelectedIndex(0);
      }
    };
    const onOpenPalette = () => {
      setOpen(true);
      setQuery("");
      setSelectedIndex(0);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("krondocs:open-command-palette", onOpenPalette);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(
        "krondocs:open-command-palette",
        onOpenPalette,
      );
    };
  }, []);

  if (!open) return null;

  const activeIdx = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  const choose = (item: CommandItem) => {
    setOpen(false);
    setQuery("");
    onNavigate(item.route);
  };

  const optionId = (item: CommandItem) => `${listId}-${item.id}`;

  return (
    <ModalDialog
      className="command-palette-modal"
      aria-label="Paleta de comandos rápidos"
      onClose={() => setOpen(false)}
    >
      <div className="command-palette-search">
        <Icon icon={Search} size="compact" />
        <TextInput
          type="search"
          autoFocus
          role="combobox"
          aria-expanded={filtered.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            filtered[activeIdx] ? optionId(filtered[activeIdx]) : undefined
          }
          placeholder="Ir a vista o acción… (Ctrl+K)"
          aria-label="Buscar vista o comando"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!filtered.length) return;
              const step = event.key === "ArrowDown" ? 1 : -1;
              const next =
                (activeIdx + step + filtered.length) % filtered.length;
              setSelectedIndex(next);
              document
                .getElementById(optionId(filtered[next]))
                ?.scrollIntoView({ block: "nearest" });
            } else if (event.key === "Enter" && filtered[activeIdx]) {
              event.preventDefault();
              choose(filtered[activeIdx]);
            }
          }}
        />
      </div>
      {filtered.length === 0 && (
        <p className="command-palette-empty" role="status">
          Sin resultados para &ldquo;{query}&rdquo;.
        </p>
      )}
      <ul
        className="command-palette-list"
        id={listId}
        role="listbox"
        aria-label="Vistas y comandos"
        hidden={filtered.length === 0}
      >
        {filtered.map((item, idx) => (
          <li
            key={item.id}
            id={optionId(item)}
            role="option"
            aria-selected={idx === activeIdx}
            className="command-palette-item"
            // El foco permanece en el campo: la opción activa se anuncia desde él.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(item)}
          >
            <strong>{item.label}</strong>
            <span>{item.description}</span>
          </li>
        ))}
      </ul>
      <div className="command-palette-footer" aria-hidden="true">
        <span>KronDocs · Navegación rápida</span>
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> mover · <kbd>Enter</kbd> abrir ·{" "}
          <kbd>Esc</kbd> cerrar
        </span>
      </div>
    </ModalDialog>
  );
}
