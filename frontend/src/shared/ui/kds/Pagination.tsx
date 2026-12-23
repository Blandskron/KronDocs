import type { ReactNode } from "react";
import { Button } from "./Button.tsx";

export type PaginationProps = {
  /** Nombre de la región de navegación («Paginación de auditoría»). */
  label: string;
  /** Resumen visible y anunciado, por ejemplo «1–50 de 120 documentos». */
  status: ReactNode;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** Bloquea ambos botones mientras llega la página, sin quitarles el foco. */
  busy?: boolean;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
};

/**
 * Paginación por desplazamiento sobre `.k-nav`. Los botones no disponibles usan
 * `aria-disabled` para que el foco no se pierda al llegar al primer o último tramo.
 */
export function Pagination({
  label,
  status,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  busy = false,
  previousLabel = "Página anterior",
  nextLabel = "Página siguiente",
  className,
}: PaginationProps) {
  // Con una sola página basta el resumen.
  const hasPages = hasPrevious || hasNext;
  const canGoBack = hasPrevious && !busy;
  const canAdvance = hasNext && !busy;
  return (
    <nav
      className={["k-nav", "kd-pagination", className]
        .filter(Boolean)
        .join(" ")}
      aria-label={label}
    >
      {hasPages && (
        <Button
          aria-disabled={!canGoBack}
          onClick={canGoBack ? onPrevious : undefined}
        >
          {previousLabel}
        </Button>
      )}
      <span role="status">{status}</span>
      {hasPages && (
        <Button
          aria-disabled={!canAdvance}
          onClick={canAdvance ? onNext : undefined}
        >
          {nextLabel}
        </Button>
      )}
    </nav>
  );
}
