import {
  createElement,
  forwardRef,
  type ComponentPropsWithoutRef,
} from "react";

export type KdsButtonProps = ComponentPropsWithoutRef<"button"> & {
  /** `danger` es una extensión de KronDocs (FB-02). */
  variant?: "primary" | "secondary" | "quiet" | "danger";
  /** `square` es la variante solo-icono de KronDocs (FB-02). */
  shape?: "square";
};

export const KdsButton = forwardRef<HTMLButtonElement, KdsButtonProps>(
  function KdsButton(
    { variant = "primary", shape, type = "button", className, ...props },
    ref,
  ) {
    return createElement("button", {
      ...props,
      type,
      ref,
      className: ["k-button", className].filter(Boolean).join(" "),
      "data-variant": variant,
      "data-shape": shape,
    });
  },
);

/** Tipos de texto de una línea. Casillas, radios y selectores tienen su adaptador. */
export type KdsTextInputType =
  "text" | "email" | "password" | "search" | "tel" | "url";

export type KdsTextInputProps = Omit<
  ComponentPropsWithoutRef<"input">,
  "type"
> & { type?: KdsTextInputType };

export const KdsTextInput = forwardRef<HTMLInputElement, KdsTextInputProps>(
  function KdsTextInput({ type = "text", className, ...props }, ref) {
    return createElement("input", {
      ...props,
      ref,
      type,
      className: ["k-input", className].filter(Boolean).join(" "),
    });
  },
);

export type KdsTextareaProps = ComponentPropsWithoutRef<"textarea">;

export const KdsTextarea = forwardRef<HTMLTextAreaElement, KdsTextareaProps>(
  function KdsTextarea({ className, ...props }, ref) {
    return createElement("textarea", {
      ...props,
      ref,
      className: ["k-input", className].filter(Boolean).join(" "),
    });
  },
);

export type KdsTableProps = ComponentPropsWithoutRef<"table">;

export const KdsTable = forwardRef<HTMLTableElement, KdsTableProps>(
  function KdsTable({ className, ...props }, ref) {
    return createElement("table", {
      ...props,
      ref,
      className: ["k-table", className].filter(Boolean).join(" "),
    });
  },
);
