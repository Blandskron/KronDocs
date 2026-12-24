import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { KdsButton, type KdsButtonProps } from "./index";

const variants = {
  primary: "primary",
  secondary: "secondary",
  ghost: "quiet",
  danger: "danger",
} as const satisfies Record<string, KdsButtonProps["variant"]>;

export type ButtonVariant = keyof typeof variants;

export interface ButtonProps extends ComponentPropsWithoutRef<"button"> {
  variant?: ButtonVariant;
  /** Desactiva el botón y lo anuncia como ocupado mientras dura la acción. */
  busy?: boolean;
}

/** Botón de texto de KronDocs sobre `.k-button`. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = "secondary", busy = false, disabled, ...props },
    ref,
  ) {
    return (
      <KdsButton
        aria-busy={busy || undefined}
        {...props}
        ref={ref}
        variant={variants[variant]}
        disabled={disabled || busy}
      />
    );
  },
);

/** Enlace con aspecto de botón primario, para salir a otra página o sitio. */
export const ButtonLink = forwardRef<
  HTMLAnchorElement,
  ComponentPropsWithoutRef<"a">
>(function ButtonLink({ className, ...props }, ref) {
  return (
    <a
      {...props}
      ref={ref}
      className={["k-button", className].filter(Boolean).join(" ")}
    />
  );
});

type AccessibleName =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-label"?: string; "aria-labelledby": string };

export type IconButtonProps = Omit<
  ComponentPropsWithoutRef<"button">,
  "aria-label" | "aria-labelledby"
> &
  AccessibleName & { variant?: ButtonVariant };

/**
 * Botón cuadrado solo-icono. El nombre accesible es obligatorio y el icono
 * interior queda decorativo.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton({ variant = "secondary", ...props }, ref) {
    return (
      <KdsButton
        {...props}
        ref={ref}
        variant={variants[variant]}
        shape="square"
      />
    );
  },
);
