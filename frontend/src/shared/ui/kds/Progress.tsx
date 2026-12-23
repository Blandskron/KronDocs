import { forwardRef, type ComponentPropsWithoutRef } from "react";

export type ProgressProps = Omit<
  ComponentPropsWithoutRef<"progress">,
  "value" | "max" | "children" | "aria-label"
> & {
  /** Nombre accesible: incluye el objeto («Progreso de Contrato.pdf»). */
  label: string;
  /** Avance entre 0 y `max`. Sin un número válido, la barra es indeterminada. */
  value?: number | null;
  max?: number;
};

/** Barra de progreso nativa (extensión FB-16). */
export const Progress = forwardRef<HTMLProgressElement, ProgressProps>(
  function Progress({ label, value, max = 100, className, ...props }, ref) {
    const known = typeof value === "number" && Number.isFinite(value);
    return (
      <progress
        {...props}
        ref={ref}
        className={["kd-progress", className].filter(Boolean).join(" ")}
        aria-label={label}
        max={max}
        value={known ? Math.min(max, Math.max(0, value)) : undefined}
      />
    );
  },
);
