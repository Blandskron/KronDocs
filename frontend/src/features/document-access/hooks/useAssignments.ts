import type { DocumentItem } from "@/entities/document/model/types.ts";
import { listTenantMemberships } from "@/features/tenant-admin/api/tenant-admin.api.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useEffect, useState } from "react";
import {
  acceptAssignment,
  assignDocument,
  cancelAssignment,
  listAssignedToMe,
  listManagedByMe,
  listNotifications,
  markNotificationRead,
  rejectAssignment,
  signAssignment,
  type Assignment,
  type Notification,
} from "../api/document-access.api.ts";
import type { AssignmentForm } from "../ui/AssignDocumentModal.tsx";
import { useWorkflowList } from "./useWorkflowList.ts";

/** Asignaciones recibidas y gestionadas, notificaciones y sus acciones. */
export function useAssignments({
  client,
  workspaceClient,
  canAssign,
  onError,
}: {
  client: MaybeClient;
  workspaceClient: MaybeClient;
  canAssign: boolean;
  /** Recibe "" al empezar y el mensaje si la acción falla. */
  onError: (message: string) => void;
}) {
  const assigned = useWorkflowList(client, listAssignedToMe);
  const managed = useWorkflowList(client, listManagedByMe);
  const notifications = useWorkflowList(client, listNotifications);
  const [users, setUsers] = useState<
    Awaited<ReturnType<typeof listTenantMemberships>>
  >([]);
  const [readingId, setReadingId] = useState("");

  useEffect(() => {
    if (!canAssign) return;
    let current = true;
    listTenantMemberships(workspaceClient)
      .then((members) => members.filter((member) => member.status === "ACTIVE"))
      .catch(() => [])
      .then((members) => {
        if (current) setUsers(members);
      });
    return () => {
      current = false;
    };
  }, [workspaceClient, canAssign]);

  const reload = () =>
    Promise.all([assigned.reload(), managed.reload(), notifications.reload()]);

  async function assign(document: DocumentItem, form: AssignmentForm) {
    onError("");
    try {
      await assignDocument(client, document.documentId, form);
      await managed.reload();
      return true;
    } catch (caught) {
      onError(toError(caught).message);
      return false;
    }
  }

  async function act(
    { assignmentId }: Assignment,
    action: string,
    detail = "",
  ) {
    onError("");
    try {
      if (action === "accept") await acceptAssignment(client, assignmentId);
      if (action === "reject")
        await rejectAssignment(client, assignmentId, detail);
      if (action === "sign") await signAssignment(client, assignmentId, detail);
      if (action === "cancel") await cancelAssignment(client, assignmentId);
      await reload();
      return true;
    } catch (caught) {
      const error = toError(caught);
      onError(error.message);
      // Otra persona cambió la asignación: se muestra su estado actual.
      if (error.status === 409) await reload();
      return false;
    }
  }

  async function read({ notificationId }: Notification) {
    if (readingId) return;
    setReadingId(notificationId);
    onError("");
    try {
      await markNotificationRead(client, notificationId);
      await notifications.reload();
    } catch (caught) {
      onError(toError(caught).message);
    } finally {
      setReadingId("");
    }
  }

  return {
    assigned,
    managed,
    notifications,
    users,
    readingId,
    assign,
    act,
    read,
  };
}
