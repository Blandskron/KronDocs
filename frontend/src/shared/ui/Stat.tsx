import type { ReactNode } from "react";

export type StatProps = {
  label: string;
  value: number | string;
  /** Matiz breve de la cifra: «2 favoritos cargados». */
  hint?: ReactNode;
};

/** Cifra con su nombre. Va dentro de `StatGroup`. */
export function Stat({ label, value, hint }: StatProps) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd className="stat-value">{value}</dd>
      {hint && <dd className="stat-hint">{hint}</dd>}
    </div>
  );
}

/**
 * Fila de indicadores en una sola superficie. Extensión FB-15 hasta que KDS
 * publique `k-stat`.
 */
export function StatGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <dl className="stat-group" aria-label={label}>
      {children}
    </dl>
  );
}
