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
  "text" | "email" | "password" | "search" | "tel" | "url" | "datetime-local";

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

export type KdsSelectProps = ComponentPropsWithoutRef<"select">;

export const KdsSelect = forwardRef<HTMLSelectElement, KdsSelectProps>(
  function KdsSelect({ className, ...props }, ref) {
    return createElement("select", {
      ...props,
      ref,
      className: ["k-input", className].filter(Boolean).join(" "),
    });
  },
);

export type KdsCheckProps = Omit<
  ComponentPropsWithoutRef<"input">,
  "type" | "role"
>;

function checkControl(type: "checkbox" | "radio", isSwitch = false) {
  return forwardRef<HTMLInputElement, KdsCheckProps>(function KdsCheck(
    { className, ...props },
    ref,
  ) {
    return createElement("input", {
      ...props,
      ref,
      type,
      role: isSwitch ? "switch" : undefined,
      "data-switch": isSwitch ? "" : undefined,
      className: ["k-check", className].filter(Boolean).join(" "),
    });
  });
}

export const KdsCheckbox = checkControl("checkbox");
export const KdsRadio = checkControl("radio");
/** Casilla con role="switch": el estado se anuncia como activado o desactivado. */
export const KdsSwitch = checkControl("checkbox", true);

export type KdsCardProps = ComponentPropsWithoutRef<"section"> & {
  /** Elemento contenedor. Por defecto `section`; usa `article` para contenido autónomo. */
  as?: "section" | "article" | "div" | "aside";
};

/** Tarjeta única sobre `.k-card`. No es interactiva: no la envuelvas en un enlace. */
export const KdsCard = forwardRef<HTMLElement, KdsCardProps>(function KdsCard(
  { as = "section", className, ...props },
  ref,
) {
  return createElement(as, {
    ...props,
    ref,
    className: ["k-card", className].filter(Boolean).join(" "),
  });
});

export type KdsInsetProps = ComponentPropsWithoutRef<"div"> & {
  /** `row` reparte el contenido en una fila que se envuelve. */
  layout?: "row";
};

/** Zona destacada dentro de una tarjeta: sustituye a la tarjeta anidada. */
export const KdsInset = forwardRef<HTMLDivElement, KdsInsetProps>(
  function KdsInset({ layout, className, ...props }, ref) {
    return createElement("div", {
      ...props,
      ref,
      "data-layout": layout,
      className: ["k-inset", className].filter(Boolean).join(" "),
    });
  },
);

/**
 * Estados de `.k-badge`. success, warning y error vienen de KDS; info, accent
 * y los roles documentales ai, verified y pending son extensión (FB-04).
 */
export type KdsBadgeStatus =
  | "success"
  | "warning"
  | "error"
  | "info"
  | "accent"
  | "ai"
  | "verified"
  | "pending";

export type KdsBadgeProps = ComponentPropsWithoutRef<"span"> & {
  /** Sin estado, el badge es neutro. El texto debe nombrar el estado: el color solo lo refuerza. */
  status?: KdsBadgeStatus;
};

export const KdsBadge = forwardRef<HTMLSpanElement, KdsBadgeProps>(
  function KdsBadge({ status, className, ...props }, ref) {
    return createElement("span", {
      ...props,
      ref,
      "data-status": status,
      className: ["k-badge", className].filter(Boolean).join(" "),
    });
  },
);

export type KdsAlertStatus = "info" | "success" | "warning" | "error";

export type KdsAlertProps = ComponentPropsWithoutRef<"div"> & {
  status?: KdsAlertStatus;
};

/** Contenedor `.k-alert`. El rol lo decide InlineAlert; aquí no se fija. */
export const KdsAlert = forwardRef<HTMLDivElement, KdsAlertProps>(
  function KdsAlert({ status = "info", className, ...props }, ref) {
    return createElement("div", {
      ...props,
      ref,
      "data-status": status,
      className: ["k-alert", className].filter(Boolean).join(" "),
    });
  },
);
