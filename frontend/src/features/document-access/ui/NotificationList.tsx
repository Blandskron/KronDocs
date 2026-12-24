import { SectionHeading } from "@/features/document-library/ui/SectionHeading.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { formatDate } from "@/shared/utils/format.ts";
import { Bell } from "lucide-react";
import type { Notification } from "../api/document-access.api.ts";
import {
  WorkflowPagination,
  type WorkflowPage,
} from "./AssignmentWorkflow.tsx";

export function NotificationList({
  notifications,
  page,
  readingId,
  onRead,
}: {
  notifications: Notification[];
  page: WorkflowPage;
  /** Notificación que se está marcando como leída. */
  readingId: string;
  onRead: (notification: Notification) => void;
}) {
  return (
    <section className="library-section">
      <SectionHeading
        title="Notificaciones"
        count={`${notifications.length} eventos cargados`}
      />
      {notifications.map((notification) => (
        <Card
          as="article"
          className="notification-card"
          key={notification.notificationId}
        >
          <h3>{notification.title}</h3>
          <p>{notification.body}</p>
          <div className="notification-card-footer">
            <small>{formatDate(notification.createdAt)}</small>
            {notification.status === "UNREAD" && (
              <Button
                disabled={Boolean(readingId)}
                onClick={() => onRead(notification)}
              >
                {readingId === notification.notificationId
                  ? "Marcando…"
                  : "Marcar como leída"}
              </Button>
            )}
          </div>
        </Card>
      ))}
      {!notifications.length && !page.loading && !page.error && (
        <EmptyState
          as="div"
          headingLevel="h3"
          icon={Bell}
          title="No tienes notificaciones."
        />
      )}
      <WorkflowPagination page={page} />
    </section>
  );
}
