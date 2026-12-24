import { Lock, Palette, Shield, User } from "lucide-react";
import { useState } from "react";

import { env } from "@/app/config/env.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import type { PageProps } from "@/app/router/useAppRouter.ts";
import { buildKronIamAccountUrl } from "@/features/auth/lib/kroniam-oidc.ts";
import { ProfileForm } from "@/features/profile/components/ProfileForm.tsx";
import { ProfilePermissions } from "@/features/profile/components/ProfilePermissions.tsx";
import { useProfile } from "@/features/profile/hooks/useProfile.ts";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { PageState } from "@/shared/components/PageState.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button, ButtonLink } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { AppearanceSettings } from "./AppearanceSettings.tsx";
import "@/shared/styles/extensions/profile.css";

const TABS = [
  { id: "personal", label: "Información Personal", icon: User },
  { id: "security", label: "Seguridad", icon: Lock },
  { id: "appearance", label: "Apariencia", icon: Palette },
  { id: "permissions", label: "Permisos y Accesos", icon: Shield },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Otras vistas piden una sección concreta antes de navegar aquí. */
function takeRequestedTab(): TabId {
  const requested = sessionStorage.getItem("blandskron:profile-tab");
  sessionStorage.removeItem("blandskron:profile-tab");
  return TABS.find((tab) => tab.id === requested)?.id ?? "personal";
}

export function ProfilePage(props: PageProps) {
  const { profileSessionKey } = useAuthContext();
  return <ProfileEditor key={profileSessionKey || "signed-out"} {...props} />;
}

function ProfileEditor({ onNavigate }: PageProps) {
  const { currentUser, profileClient, setProfile } = useAuthContext();
  const [activeTab, setActiveTab] = useState(takeRequestedTab);
  const state = useProfile(profileClient, setProfile);

  return (
    <main id="main-content" tabIndex={-1} className="profile-page">
      <PageHeader
        eyebrow="KronDocs · Cuenta"
        title="Mi perfil"
        description="Configura tu cuenta y revisa tus accesos asignados."
        icon={<User size={20} />}
      />
      <div
        className="profile-tabs"
        role="group"
        aria-label="Secciones del perfil"
      >
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            aria-pressed={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              state.clearSuccess();
            }}
          >
            <Icon icon={tab.icon} size="compact" />
            {tab.label}
          </Button>
        ))}
      </div>
      {activeTab === "appearance" ? (
        <AppearanceSettings />
      ) : state.error && !state.profile ? (
        <InlineAlert
          status="error"
          urgent
          action={
            <Button onClick={state.reload} disabled={!profileClient}>
              Volver a cargar perfil
            </Button>
          }
        >
          {state.error}
        </InlineAlert>
      ) : state.isLoading || !state.profile ? (
        <PageState title="Cargando el perfil…" loading inline />
      ) : activeTab === "personal" ? (
        <ProfileForm
          state={state}
          client={profileClient}
          accountName={currentUser?.displayName || currentUser?.username || ""}
          accountEmail={currentUser?.email}
          onCancel={() => onNavigate?.(appRoutes.chat)}
        />
      ) : activeTab === "security" ? (
        <Card aria-labelledby="profile-security-title">
          <h2 id="profile-security-title">Contraseña y sesiones</h2>
          <p>
            Tu contraseña, tus sesiones abiertas y la verificación en dos pasos
            se gestionan en tu cuenta de KronIAM.
          </p>
          <div className="profile-form-actions">
            <ButtonLink
              href={buildKronIamAccountUrl(env.kroniamIssuer)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir mi cuenta de KronIAM
            </ButtonLink>
          </div>
        </Card>
      ) : (
        currentUser && <ProfilePermissions user={currentUser} />
      )}
    </main>
  );
}
