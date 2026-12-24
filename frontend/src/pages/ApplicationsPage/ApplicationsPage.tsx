import type { PageProps } from "@/app/router/useAppRouter.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import {
  hasTenantPermission,
  isTenantAdmin,
} from "@/entities/auth/model/auth.user.ts";
import { GoogleDriveApplication } from "@/features/google-drive-import/GoogleDriveApplication.tsx";
import { useDriveForm } from "@/features/google-drive-import/useDriveForm.ts";
import { MarkdownBatchImportCard } from "@/features/markdown-import/MarkdownBatchImportCard.tsx";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { AppWindow, Cloud } from "lucide-react";
import "@/shared/styles/extensions/applications.css";

const DESTINATION = { metadata: { imported_from_applications: true } };

export function ApplicationsPage({
  activeView = appRoutes.applications,
  onNavigate,
}: PageProps & { activeView?: string }) {
  const {
    currentUser,
    documentClient,
    googleDriveImportClient,
    profileSessionKey,
  } = useAuthContext();
  const drive = useDriveForm({
    client: googleDriveImportClient,
    scope: profileSessionKey,
    destination: DESTINATION,
  });

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="applications-page blandskron-screen"
    >
      {activeView === appRoutes.googleDriveApplication ? (
        <GoogleDriveApplication
          drive={drive}
          onBack={() => onNavigate?.(appRoutes.applications)}
        />
      ) : (
        <section className="applications-content">
          <PageHeader
            eyebrow="KronDocs · Conectores"
            title="Aplicaciones"
            description="Conecta fuentes externas o importa colecciones Markdown/ZIP para traer documentos a KronDocs."
            icon={<AppWindow size={20} />}
          />
          <div className="applications-grid">
            <Card aria-labelledby="drive-heading">
              <div className="application-heading">
                <span className="application-icon" aria-hidden="true">
                  <Icon icon={Cloud} />
                </span>
                <div>
                  <h2 id="drive-heading">Google Drive</h2>
                  <p>
                    Importa archivos a tu biblioteca documental con una cuenta
                    de Google configurada.
                  </p>
                </div>
              </div>
              <Button
                onClick={() => onNavigate?.(appRoutes.googleDriveApplication)}
              >
                Abrir Google Drive
              </Button>
            </Card>
            <MarkdownBatchImportCard
              documentClient={documentClient}
              canUpload={
                isTenantAdmin(currentUser) ||
                hasTenantPermission(currentUser, "upload_documents")
              }
            />
          </div>
        </section>
      )}
    </main>
  );
}
