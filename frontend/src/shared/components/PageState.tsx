import type { ReactNode } from "react";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { ErrorState } from "@/shared/ui/ErrorState.tsx";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import { Button } from "./Button/Button.tsx";

export function PageState({
  title,
  description,
  retry,
  loading = false,
  empty = false,
  icon,
  action,
}: {
  title: string;
  description?: string;
  retry?: () => void;
  loading?: boolean;
  empty?: boolean;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  if (empty) {
    return (
      <main className="page-state" id="main-content" tabIndex={-1}>
        <EmptyState
          as="div"
          headingLevel="h1"
          title={title}
          description={description}
          icon={icon}
          action={
            action ??
            (retry ? <Button onClick={retry}>Volver a cargar</Button> : null)
          }
        />
      </main>
    );
  }

  if (loading) {
    return (
      <main className="page-state" id="main-content" tabIndex={-1}>
        <div role="status">
          <Icon icon={LoaderCircle} className="loading-icon" size="large" />
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="page-state" id="main-content" tabIndex={-1}>
      <ErrorState
        as="div"
        headingLevel="h1"
        title={title}
        description={description}
        icon={icon}
        onRetry={retry}
        action={action}
      />
    </main>
  );
}
