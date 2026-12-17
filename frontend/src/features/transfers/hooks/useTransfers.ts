import { createTransferController } from "@/features/transfers/transfer-controller.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { useEffect, useMemo, useSyncExternalStore } from "react";

// visible=false mantiene el diario activo sin consultar el historial hasta que se abra.
export function useTransfers(apiClient: MaybeClient, { visible = true } = {}) {
  const controller = useMemo(
    () => createTransferController(apiClient),
    [apiClient],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  useEffect(() => {
    controller.start(false);
    return () => controller.dispose();
  }, [controller]);
  useEffect(() => controller.setVisible(visible), [controller, visible]);
  return { ...controller, ...state };
}
