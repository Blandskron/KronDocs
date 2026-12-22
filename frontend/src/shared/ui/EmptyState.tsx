import type { HTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Icon } from "@/shared/ui/kds/Icon.tsx";

export interface EmptyStateProps extends HTMLAttributes<HTMLElement> {
  /** Título breve y directo que describe el estado vacío. */
  title: string;
  /** Explicación opcional sobre qué aparecerá aquí o cómo empezar. */
  description?: string;
  /** Icono decorativo de Lucide que refuerza el contexto. */
  icon?: LucideIcon;
  /** Acción principal sugerida (normalmente un Button o enlace). */
  action?: ReactNode;
  /** Acción secundaria opcional. */
  secondaryAction?: ReactNode;
  /** Elemento semántico contenedor (`section` por defecto). */
  as?: "section" | "div";
  /** Nivel de encabezado semántico según la jerarquía de la vista. */
  headingLevel?: "h1" | "h2" | "h3";
  /** Variante compacta para paneles laterales o tarjetas acotadas. */
  compact?: boolean;
}

/**
 * Estado vacío reutilizable de KronDocs (extensión FB-01 sobre tokens KDS).
 * Presenta icono opcional, título, descripción breve y primera acción.
 */
export function EmptyState({
  title,
  description,
  icon,
  action,
  secondaryAction,
  as = "section",
  headingLevel = "h2",
  compact = false,
  className,
  ...props
}: EmptyStateProps) {
  const Container = as;
  const Heading = headingLevel;
  const classes = ["kd-empty-state", className].filter(Boolean).join(" ");

  return (
    <Container
      className={classes}
      data-compact={compact ? "true" : undefined}
      {...props}
    >
      {icon && (
        <span className="kd-empty-state__icon" aria-hidden="true">
          <Icon icon={icon} size={compact ? "default" : "large"} />
        </span>
      )}
      <div className="kd-empty-state__body">
        <Heading className="kd-empty-state__title">{title}</Heading>
        {description && (
          <p className="kd-empty-state__description">{description}</p>
        )}
      </div>
      {(action || secondaryAction) && (
        <div className="kd-empty-state__actions">
          {action}
          {secondaryAction}
        </div>
      )}
    </Container>
  );
}
