import type { AppRoute, Navigate } from "@/app/router/useAppRouter.ts";
import { Menu } from "lucide-react";
import type { PropsWithChildren } from "react";
import { Suspense, useEffect, useState } from "react";

import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { useConversationsContext } from "@/app/providers/ConversationsProvider.tsx";
import { Brand } from "@/shared/components/Brand/Brand.tsx";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary.tsx";
import { IconButton } from "@/shared/components/IconButton/IconButton.tsx";
import { ModalDialog } from "@/shared/components/ModalDialog.tsx";
import { PageState } from "@/shared/components/PageState.tsx";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery.ts";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Sidebar } from "@/widgets/Sidebar/Sidebar.tsx";

/** Hasta este ancho la navegación es un cajón. Igual que en navigation.css. */
const DRAWER_QUERY = "(max-width: 1023px)";

/**
 * Estructura única de las páginas con sesión. Se mantiene montada al navegar,
 * por lo que la barra lateral conserva su estado; cada página aporta su `main`.
 */
export function AuthenticatedLayout({
  route,
  section,
  onNavigate,
  children,
}: PropsWithChildren<{
  route: AppRoute;
  /** Entrada del menú que agrupa la vista. Las vistas de una página la comparten. */
  section: AppRoute;
  onNavigate: Navigate;
}>) {
  const { currentUser, logout } = useAuthContext();
  const {
    activeConversation,
    conversations,
    deleteConversation,
    setActiveId,
    startNewChat,
  } = useConversationsContext();
  const usesDrawer = useMediaQuery(DRAWER_QUERY);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!usesDrawer) setDrawerOpen(false);
  }, [usesDrawer]);

  const sidebar = (
    <Sidebar
      activeConversation={activeConversation}
      activeRoute={section}
      collapsed={!usesDrawer && collapsed}
      conversations={conversations}
      onClose={() => (usesDrawer ? setDrawerOpen(false) : setCollapsed(true))}
      onCreateConversation={startNewChat}
      onDeleteConversation={deleteConversation}
      onLogout={logout}
      onNavigate={(path, replace) => {
        setDrawerOpen(false);
        onNavigate(path, replace);
      }}
      onOpen={() => setCollapsed(false)}
      onSelectConversation={setActiveId}
      user={currentUser}
    />
  );

  return (
    <div
      className={`app-shell ${!usesDrawer && collapsed ? "sidebar-collapsed" : ""}`.trim()}
    >
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      {usesDrawer ? (
        <header className="app-topbar">
          <IconButton
            aria-label="Abrir navegación"
            aria-expanded={drawerOpen}
            aria-controls={drawerOpen ? "navigation-drawer" : undefined}
            onClick={() => setDrawerOpen(true)}
          >
            <Icon icon={Menu} />
          </IconButton>
          <Brand variant="compact" />
        </header>
      ) : (
        sidebar
      )}
      {usesDrawer && drawerOpen && (
        <ModalDialog
          className="navigation-drawer"
          id="navigation-drawer"
          aria-label="Navegación principal"
          onClose={() => setDrawerOpen(false)}
        >
          {sidebar}
        </ModalDialog>
      )}
      <ErrorBoundary resetKey={route}>
        {/* La clave retira la página anterior: nunca conviven dos `main`. */}
        <Suspense
          key={section}
          fallback={<PageState title="Cargando página…" loading />}
        >
          {children}
          <PageFocus />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

/** Lleva el foco al contenido cuando la página nueva ya está en pantalla. */
function PageFocus() {
  useEffect(() => {
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, []);
  return null;
}
