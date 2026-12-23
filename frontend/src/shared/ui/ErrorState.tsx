import type { HTMLAttributes, ReactNode } from "react";
import { AlertTriangle, type LucideIcon } from "lucide-react";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";

export interface ErrorStateProps extends HTMLAttributes<HTMLElement> {
  /** Mensaje principal comprensible para el usuario (sin trazas técnicas). */
  title: string;
  /** Explicación breve opcional sobre cómo recuperarse. */
  description?: string;
  /** Icono decorativo opcional (`AlertTriangle` por defecto). */
  icon?: LucideIcon;
  /** Manejador de reintento para renderizar el botón estándar de recuperación. */
  onRetry?: () => void;
  /** Etiqueta del botón de reintento (`"Volver a cargar"` por defecto). */
  retryLabel?: string;
  /** Acción personalizada en lugar del botón de reintento por defecto. */
  action?: ReactNode;
  /** Elemento semántico contenedor (`section` por defecto). */
  as?: "section" | "div";
  /** Nivel de encabezado semántico según la jerarquía de la vista. */
  headingLevel?: "h1" | "h2" | "h3";
  /** Variante compacta para paneles acotados. */
  compact?: boolean;
}

/**
 * Estado de error bloqueante de KronDocs sobre tokens KDS.
 * Expone `role="alert"` sin mostrar detalles técnicos y ofrece recuperación.
 */
export function ErrorState({
  title,
  description,
  icon = AlertTriangle,
  onRetry,
  retryLabel = "Volver a cargar",
  action,
  as = "section",
  headingLevel = "h2",
  compact = false,
  className,
  ...props
}: ErrorStateProps) {
  const Container = as;
  const Heading = headingLevel;
  const classes = ["kd-error-state", className].filter(Boolean).join(" ");
  const resolvedAction =
    action ??
    (onRetry ? (
      <Button variant="primary" onClick={onRetry}>
        {retryLabel}
      </Button>
    ) : null);

  return (
    <Container
      {...props}
      role="alert"
      className={classes}
      data-compact={compact ? "true" : undefined}
    >
      <span className="kd-error-state__icon" aria-hidden="true">
        <Icon icon={icon} size={compact ? "default" : "large"} />
      </span>
      <div className="kd-error-state__body">
        <Heading className="kd-error-state__title">{title}</Heading>
        {description && (
          <p className="kd-error-state__description">{description}</p>
        )}
      </div>
      {resolvedAction && (
        <div className="kd-error-state__actions">{resolvedAction}</div>
      )}
    </Container>
  );
}
