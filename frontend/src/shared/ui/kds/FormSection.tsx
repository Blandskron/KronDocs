import { useId, type ReactNode } from "react";

export type FormSectionProps = {
  title: string;
  /** Explica para qué se usan los datos del grupo. */
  description?: ReactNode;
  /** Campos del grupo: Field, Checkbox, RadioGroup… */
  children: ReactNode;
  /** Botones propios de la sección. */
  actions?: ReactNode;
  headingLevel?: "h2" | "h3" | "h4";
  className?: string;
};

/** Grupo de campos con encabezado. Va dentro de un `form`; no crea uno propio. */
export function FormSection({
  title,
  description,
  children,
  actions,
  headingLevel: Heading = "h2",
  className,
}: FormSectionProps) {
  const id = useId();
  return (
    <section
      className={["kd-form-section", className].filter(Boolean).join(" ")}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
    >
      <div className="kd-form-section__header">
        <Heading id={`${id}-title`}>{title}</Heading>
        {description && <p id={`${id}-description`}>{description}</p>}
      </div>
      <div className="kd-form-section__fields">{children}</div>
      {actions && <div className="kd-form-section__actions">{actions}</div>}
    </section>
  );
}
