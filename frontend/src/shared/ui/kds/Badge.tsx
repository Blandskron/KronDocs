import type { ReactNode } from "react";
import { KdsBadge, type KdsBadgeProps, type KdsBadgeStatus } from "./index";

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "ai"
  | "verified"
  | "pending";

export type BadgeProps = Omit<KdsBadgeProps, "status"> & {
  variant?: BadgeVariant;
  /** Icono decorativo: se oculta a tecnologías de apoyo. */
  icon?: ReactNode;
};

const statusByVariant: Record<BadgeVariant, KdsBadgeStatus | undefined> = {
  neutral: undefined,
  accent: "accent",
  success: "success",
  warning: "warning",
  danger: "error",
  info: "info",
  ai: "ai",
  verified: "verified",
  pending: "pending",
};

/** Etiqueta de estado sobre `.k-badge`. Usa siempre un texto que nombre el estado. */
export function Badge({
  variant = "neutral",
  icon,
  children,
  ...props
}: BadgeProps) {
  return (
    <KdsBadge {...props} status={statusByVariant[variant]}>
      {icon ? (
        <span className="badge-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </KdsBadge>
  );
}
