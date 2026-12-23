import type { Navigate } from "@/app/router/useAppRouter.ts";
import type { AuthUser } from "@/entities/auth/model/types.ts";
import type { Conversation } from "@/entities/conversation/model/types.ts";
import {
  AppWindow,
  Building2,
  Cpu,
  FileSearch,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
interface SidebarProps {
  activeConversation?: Conversation;
  activeRoute: string;
  collapsed: boolean;
  conversations: Conversation[];
  onClose: () => void;
  onOpen: () => void;
  onCreateConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onLogout: () => void;
  onNavigate: Navigate;
  onSelectConversation: (id: string) => void;
  user: AuthUser | null;
}

import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { useTheme } from "@/app/providers/ThemeProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import {
  hasTenantPermission,
  isTenantAdmin,
} from "@/entities/auth/model/auth.user";
import { usePrivateAvatar } from "@/features/profile/hooks/usePrivateAvatar.ts";
import { Brand } from "@/shared/components/Brand/Brand.tsx";
import { IconButton } from "@/shared/components/IconButton/IconButton.tsx";
import { ActionMenu, type ActionMenuItem } from "@/shared/ui/ActionMenu.tsx";
import { ThemeSwitcher } from "@/shared/components/ThemeSwitcher/ThemeSwitcher.tsx";

export function Sidebar({
  activeConversation,
  activeRoute,
  collapsed,
  conversations,
  onClose,
  onCreateConversation,
  onDeleteConversation,
  onLogout,
  onNavigate,
  onOpen,
  onSelectConversation,
  user,
}: SidebarProps) {
  const { theme, preference, setPreference, toggleTheme } = useTheme();
  const accountName = user?.displayName || user?.username || "Usuario";
  const initials = (user?.displayName || user?.username || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const { profile, profileClient } = useAuthContext();
  const avatar = usePrivateAvatar(profileClient, profile?.profile_picture_url);
  const isSuperuser = Boolean(user?.isSuperuser || profile?.is_superuser);
  const isAdmin = isTenantAdmin(user);
  const canManageAiSettings =
    isSuperuser || hasTenantPermission(user, "manage_ai_settings");
  const canUseChat = isSuperuser || hasTenantPermission(user, "use_chat");
  const canUseIntegrations =
    isSuperuser ||
    hasTenantPermission(user, "use_google_drive") ||
    hasTenantPermission(user, "use_sharepoint");
  const navItems = [
    ...(canUseChat
      ? [
          {
            route: appRoutes.chat,
            label: "Nuevo chat",
            icon: Plus,
            isNewChat: true,
          },
        ]
      : []),
    { route: appRoutes.documents, label: "Documentos", icon: FileSearch },
    ...(canUseChat
      ? [{ route: appRoutes.studio, label: "Studio", icon: Sparkles }]
      : []),
    ...(canUseIntegrations
      ? [
          {
            route: appRoutes.applications,
            label: "Aplicaciones",
            icon: AppWindow,
          },
        ]
      : []),
    ...(isAdmin
      ? [
          { route: appRoutes.admin, label: "Administración", icon: Building2 },
          { route: appRoutes.auditLogs, label: "Auditoría", icon: ShieldCheck },
        ]
      : []),
    ...(canManageAiSettings
      ? [{ route: appRoutes.settingsAi, label: "Configuración IA", icon: Cpu }]
      : []),
  ];

  function openProfile(tab: "personal" | "permissions") {
    sessionStorage.setItem("blandskron:profile-tab", tab);
    onNavigate(appRoutes.profile);
  }
  const accountItems: ActionMenuItem[] = [
    {
      id: "profile",
      label: "Editar perfil",
      icon: UserRound,
      onSelect: () => openProfile("personal"),
    },
    ...(isAdmin
      ? [
          {
            id: "permissions",
            label: "Crear grupos, usuarios y permisos",
            icon: isSuperuser ? ShieldCheck : UsersRound,
            onSelect: () => openProfile("permissions"),
          },
        ]
      : []),
    { id: "logout", label: "Cerrar sesión", icon: LogOut, onSelect: onLogout },
  ];

  const renderAvatar = () => {
    if (avatar.src) {
      return (
        <div
          className="account-avatar"
          style={{ padding: 0, overflow: "hidden" }}
        >
          <img
            src={avatar.src}
            alt="Avatar"
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            onError={avatar.onError}
          />
        </div>
      );
    }
    return <div className="account-avatar">{initials}</div>;
  };

  return (
    <aside
      aria-label="Barra lateral"
      className={`sidebar blandskron-sidebar ${collapsed ? "collapsed" : ""}`}
    >
      <div className="sidebar-top">
        <Brand variant={collapsed ? "isotipo" : "compact"} showSignature />
        <IconButton
          onClick={collapsed ? onOpen : onClose}
          aria-label={collapsed ? "Abrir menú" : "Cerrar menú"}
        >
          {collapsed ? (
            <PanelLeftOpen size={19} />
          ) : (
            <PanelLeftClose size={19} />
          )}
        </IconButton>
      </div>

      <button
        type="button"
        className="sidebar-quick-search"
        onClick={() =>
          window.dispatchEvent(new CustomEvent("krondocs:open-command-palette"))
        }
        aria-label={
          collapsed ? "Ir a vista o comando rápido (Ctrl+K)" : undefined
        }
        title="Ir a vista o comando rápido (Ctrl+K)"
      >
        <Search size={15} aria-hidden="true" />
        <span>Ir a vista…</span>
        <kbd aria-hidden="true">Ctrl+K</kbd>
      </button>

      <nav className="sidebar-nav" aria-label="Navegación principal">
        {navItems.map((item) => (
          <button
            aria-current={activeRoute === item.route ? "page" : undefined}
            className={`sidebar-nav-item ${item.isNewChat ? "sidebar-new-chat" : ""} ${activeRoute === item.route && !item.isNewChat ? "active" : ""}`.trim()}
            key={`${item.route}-${item.label}`}
            onClick={() => {
              if (item.isNewChat) onCreateConversation();
              onNavigate(item.route);
            }}
            title={item.label}
            type="button"
          >
            <item.icon size={18} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="history-label">Recientes</div>
      <nav
        className="history-list chat-history-list"
        aria-label="Historial de conversaciones"
      >
        {conversations.map((conversation) => (
          <div
            className={`history-row ${conversation.id === activeConversation?.id ? "active" : ""}`}
            key={conversation.id}
          >
            <button
              className="history-item"
              aria-current={
                conversation.id === activeConversation?.id ? "true" : undefined
              }
              onClick={() => {
                onSelectConversation(conversation.id);
                onNavigate(appRoutes.chat);
              }}
              title={conversation.title}
              type="button"
            >
              <MessageSquare size={16} />
              <span>{conversation.title}</span>
            </button>
            <IconButton
              variant="ghost"
              className="delete-chat"
              onClick={() => onDeleteConversation(conversation.id)}
              aria-label={`Eliminar chat ${conversation.title}`}
            >
              <Trash2 size={14} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        {conversations.length === 0 && (
          <p className="history-empty">Sin conversaciones todavía.</p>
        )}
      </nav>

      <div className="sidebar-footer-container">
        <ThemeSwitcher
          preference={preference}
          resolvedTheme={theme}
          collapsed={collapsed}
          onChange={setPreference}
          onToggle={toggleTheme}
        />
        <ActionMenu
          className="account-menu"
          items={accountItems}
          trigger={(props) => (
            <button
              {...props}
              type="button"
              className={`sidebar-account interactive ${activeRoute === appRoutes.profile ? "active" : ""}`.trim()}
              aria-label={collapsed ? `Cuenta de ${accountName}` : undefined}
              title={collapsed ? accountName : undefined}
            >
              {renderAvatar()}
              <div className="account-copy">
                <strong>{accountName}</strong>
                <span>{profile?.email || user?.email || "Sin correo"}</span>
              </div>
            </button>
          )}
        />
      </div>
    </aside>
  );
}
