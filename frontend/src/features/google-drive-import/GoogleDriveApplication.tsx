import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { ChevronRight, Cloud } from "lucide-react";
import {
  DriveConnectButton,
  DriveConnectionNotice,
} from "./DriveConnectionNotice.tsx";
import { DriveHistory } from "./DriveHistory.tsx";
import { DriveImportForm } from "./DriveImportForm.tsx";
import { ImportAttemptNotice } from "./ImportAttemptNotice.tsx";
import type { DriveForm } from "./useDriveForm.ts";
import "@/shared/styles/extensions/drive.css";

export function GoogleDriveApplication({
  drive,
  onBack,
}: {
  drive: DriveForm;
  onBack: () => void;
}) {
  return (
    <section className="applications-content">
      <nav className="application-breadcrumb" aria-label="Ruta">
        <Button variant="ghost" onClick={onBack}>
          Aplicaciones
        </Button>
        <Icon icon={ChevronRight} size="compact" />
        <span aria-current="page">Google Drive</span>
      </nav>

      <PageHeader
        eyebrow="KronDocs · Conectores"
        title="Google Drive"
        description="Trabaja con documentos de Google Drive, incluidos Google Docs, Sheets, Slides, PDF, texto y DOCX. Sheets y Slides se convierten a PDF; XLSX y PPTX no se admiten."
        icon={<Cloud size={20} />}
        actions={
          <div className="drive-actions">
            <DriveHistory client={drive.client} scope={drive.scope} />
            <DriveConnectButton drive={drive} />
          </div>
        }
      />

      {drive.error && (
        <InlineAlert status="error" urgent>
          {drive.error}
        </InlineAlert>
      )}
      {drive.success && (
        <InlineAlert status="success">{drive.success}</InlineAlert>
      )}
      <ImportAttemptNotice drive={drive} />
      <DriveConnectionNotice drive={drive} />

      {drive.connection.connected && (
        <Card aria-labelledby="drive-import-heading">
          <h2 id="drive-import-heading">Importar documentos</h2>
          <DriveImportForm drive={drive} />
        </Card>
      )}
    </section>
  );
}
