import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

/** Propiedades que Field inyecta en su control. */
export type FieldControlProps = {
  id?: string;
  required?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
};

export type FieldProps = {
  label: ReactNode;
  /** Un único control: TextInput, Textarea u otro elemento de formulario. */
  children: ReactElement<FieldControlProps>;
  /** Ayuda persistente. Se anuncia junto al nombre del control. */
  hint?: ReactNode;
  /** Mensaje de error. Si existe, el control queda con aria-invalid. */
  error?: ReactNode;
  required?: boolean;
  className?: string;
};

const present = (value: ReactNode) =>
  value !== undefined && value !== null && value !== false && value !== "";

/**
 * Campo etiquetado sobre `.k-field`. Vincula etiqueta, ayuda y error con el
 * control mediante `htmlFor`, `aria-describedby` y `aria-invalid`.
 */
export function Field({
  label,
  children,
  hint,
  error,
  required,
  className,
}: FieldProps) {
  const generated = useId();
  const id = children.props.id ?? `field-${generated}`;
  const hintId = present(hint) ? `${id}-hint` : undefined;
  const errorId = present(error) ? `${id}-error` : undefined;
  const describedBy =
    [children.props["aria-describedby"], hintId, errorId]
      .filter(Boolean)
      .join(" ") || undefined;
  const isRequired = required ?? children.props.required;

  return (
    <div
      className={["k-field", className].filter(Boolean).join(" ")}
      data-invalid={errorId ? "true" : undefined}
    >
      <label htmlFor={id}>
        {label}
        {isRequired && (
          <span data-field-required aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {cloneElement(children, {
        id,
        required: isRequired,
        "aria-describedby": describedBy,
        "aria-invalid": errorId ? true : children.props["aria-invalid"],
      })}
      {hintId && (
        <p id={hintId} data-field-hint>
          {hint}
        </p>
      )}
      {errorId && (
        <p id={errorId} data-field-error>
          {error}
        </p>
      )}
    </div>
  );
}
