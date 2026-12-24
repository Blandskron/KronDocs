import { env } from "@/app/config/env.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { useEffect, useState } from "react";
import { openGoogleDrivePicker } from "./google-picker.ts";
import type { DriveFile, DriveInput } from "./types.ts";
import { useDriveConnection } from "./useDriveConnection.ts";
import { useDriveImport } from "./useDriveImport.ts";

/** Conexión, selección de archivos e importación de Google Drive. */
export function useDriveForm({
  client,
  scope,
  destination,
  onImported,
}: {
  client: MaybeClient;
  scope: string | null;
  /** Carpeta y metadatos que acompañan a cada importación nueva. */
  destination: Omit<DriveInput, "files">;
  onImported?: (current: () => boolean) => void | Promise<void>;
}) {
  const connector = useDriveConnection(client, scope);
  const { connection } = connector;
  const { controller, ...importing } = useDriveImport(
    client,
    scope,
    connection,
    connector.busy,
  );
  const [fileIds, setFileIds] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<DriveFile[]>([]);

  function select(files: DriveFile[]) {
    setSelectedFiles(files);
    setFileIds(files.map((file) => file.fileId).join("\n"));
  }

  useEffect(() => {
    setSelectedFiles([]);
    setFileIds("");
  }, [client, connection.providerAccountId]);

  return {
    client,
    scope,
    connection,
    busy: importing.busy || connector.busy,
    /** La conexión se está consultando o cambiando. */
    connecting: connector.busy,
    /** Hay una importación en curso que se puede dejar de esperar. */
    importing: importing.busy,
    error: connector.error || importing.error,
    success: importing.success,
    /** Google admite la acción: integración activa y sin otra operación en curso. */
    ready: Boolean(connection.enabled) && !connection.busy,
    pickerConfigured: Boolean(env.googlePickerApiKey && env.googleClientId),
    fileIds,
    selectedFiles,
    connect: connector.connect,
    disconnect: connector.disconnect,
    refresh: connector.refresh,
    cancel: controller.cancel,
    writeFileIds(value: string) {
      setFileIds(value);
      setSelectedFiles([]);
    },
    removeFile: (fileId: string) =>
      select(selectedFiles.filter((file) => file.fileId !== fileId)),
    openPicker: () =>
      controller.picker(
        (signal) =>
          openGoogleDrivePicker({
            connection,
            signal,
            appId: env.googlePickerAppId,
            clientId: env.googleClientId,
            developerKey: env.googlePickerApiKey,
          }),
        select,
      ),
    /** Con `previous` repite la consulta de una importación sin confirmar. */
    submit(previous: DriveInput | null = null) {
      const files = selectedFiles.length
        ? selectedFiles
        : fileIds
            .split(/[\n,]/)
            .map((value) => value.trim())
            .filter(Boolean)
            .map((fileId) => ({ fileId }));
      return controller.import(
        previous || { files, ...destination },
        connection.version,
        async (_result, current) => {
          if (!previous) select([]);
          await onImported?.(current);
        },
        connector.refresh,
      );
    },
  };
}

export type DriveForm = ReturnType<typeof useDriveForm>;
