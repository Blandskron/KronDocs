import type { CSSProperties } from "react";

export type SpinnerProps = {
  /**
   * Nombre accesible. Omítelo si un texto visible ya anuncia la espera: el
   * indicador queda decorativo.
   */
  label?: string;
  /** Misma escala que Icon: 0,7, 1 y 1,4 veces `--kron-icon`. */
  size?: "compact" | "default" | "large";
  className?: string;
};

/** Indicador de espera sobre `.k-spinner`. KDS lo detiene con movimiento reducido. */
export function Spinner({ label, size = "default", className }: SpinnerProps) {
  const name = label?.trim();
  return (
    <span
      className={["k-spinner", className].filter(Boolean).join(" ")}
      data-size={size}
      role={name ? "img" : undefined}
      aria-label={name || undefined}
      aria-hidden={name ? undefined : true}
    />
  );
}

export type SkeletonProps = {
  /** Número de líneas de texto simuladas. */
  lines?: number;
  /** Alto de cada línea (por defecto 1em). */
  height?: CSSProperties["height"];
  className?: string;
};

/**
 * Silueta de contenido sobre `.k-skeleton`. Siempre decorativa: el contenedor
 * anuncia la carga con texto `role="status"` o `aria-busy`.
 */
export function Skeleton({ lines = 1, height, className }: SkeletonProps) {
  return (
    <span
      className={["kd-skeleton", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      {Array.from({ length: Math.max(1, Math.floor(lines)) }, (_, index) => (
        <span key={index} className="k-skeleton" style={{ height }} />
      ))}
    </span>
  );
}
