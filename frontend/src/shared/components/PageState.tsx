import type { ReactNode } from "react";
import { Spinner } from "@/shared/ui/kds/Loading.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { ErrorState } from "@/shared/ui/ErrorState.tsx";
import type { LucideIcon } from "lucide-react";
import { Button } from "./Button/Button.tsx";

export function PageState({
  title,
  description,
  retry,
  loading = false,
  empty = false,
  inline = false,
  icon,
  action,
}: {
  title: string;
  description?: string;
  retry?: () => void;
  loading?: boolean;
  empty?: boolean;
  /** Estado de carga dentro de una página que ya aporta su `main`. */
  inline?: boolean;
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
    const Title = inline ? "h2" : "h1";
    const status = (
      <div role="status">
        <Spinner size="large" />
        <Title>{title}</Title>
        {description && <p>{description}</p>}
      </div>
    );
    if (inline) return <div className="page-state">{status}</div>;
    return (
      <main className="page-state" id="main-content" tabIndex={-1}>
        {status}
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
