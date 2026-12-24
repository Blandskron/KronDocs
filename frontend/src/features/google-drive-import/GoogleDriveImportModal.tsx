import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Dialog, DialogBody, DialogHeader } from "@/shared/ui/kds/Dialog.tsx";
import {
  DriveConnectButton,
  DriveConnectionNotice,
} from "./DriveConnectionNotice.tsx";
import { DriveHistory } from "./DriveHistory.tsx";
import { DriveImportForm } from "./DriveImportForm.tsx";
import { ImportAttemptNotice } from "./ImportAttemptNotice.tsx";
import type { DriveForm } from "./useDriveForm.ts";
import "@/shared/styles/extensions/drive.css";

export function GoogleDriveImportModal({
  drive,
  onClose,
}: {
  drive: DriveForm;
  onClose: () => void;
}) {
  return (
    <Dialog
      size="medium"
      className="google-drive-import-modal"
      aria-labelledby="google-drive-import-title"
      onClose={onClose}
    >
      <DialogHeader
        titleId="google-drive-import-title"
        eyebrow="Importar archivos"
        title="Google Drive"
        onClose={onClose}
      />
      <DialogBody>
        {drive.error && (
          <InlineAlert status="error" urgent>
            {drive.error}
          </InlineAlert>
        )}
        <ImportAttemptNotice drive={drive} />
        <DriveConnectionNotice drive={drive} />
        {drive.connection.connected && <DriveImportForm drive={drive} />}
        <div className="drive-actions">
          {!drive.connection.connected && <DriveConnectButton drive={drive} />}
          <DriveHistory client={drive.client} scope={drive.scope} />
        </div>
      </DialogBody>
    </Dialog>
  );
}
