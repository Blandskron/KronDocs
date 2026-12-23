import { useId, type ReactNode } from "react";
import { KdsCheckbox, KdsRadio, KdsSwitch, type KdsCheckProps } from "./index";

export type ChoiceProps = KdsCheckProps & {
  /** Texto visible. El clic en la etiqueta también cambia el control. */
  label: ReactNode;
};

function choice(Control: typeof KdsCheckbox) {
  return function Choice({ label, className, ...props }: ChoiceProps) {
    return (
      <label className={["k-choice", className].filter(Boolean).join(" ")}>
        <Control {...props} />
        <span>{label}</span>
      </label>
    );
  };
}

/** Casilla de verificación etiquetada sobre `.k-check`. */
export const Checkbox = choice(KdsCheckbox);
/** Interruptor etiquetado (extensión de KronDocs: KDS no define switch). */
export const Switch = choice(KdsSwitch);
/** Opción suelta. Agrúpala con RadioGroup para obtener nombre y flechas. */
export const Radio = choice(KdsRadio);

export type RadioOption = {
  value: string;
  label: ReactNode;
  disabled?: boolean;
};

export type RadioGroupProps = {
  legend: ReactNode;
  options: RadioOption[];
  value: string;
  onChange: (value: string) => void;
  /** Nombre compartido. Sin él se genera uno: el navegador agrupa las flechas por nombre. */
  name?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * Grupo de radios nativos dentro de fieldset y legend. El navegador mueve la
 * selección con las flechas y Tab entra solo en la opción marcada.
 */
export function RadioGroup({
  legend,
  options,
  value,
  onChange,
  name,
  disabled,
  className,
}: RadioGroupProps) {
  const generated = useId();
  const group = name ?? `radio-${generated}`;
  return (
    <fieldset
      className={["k-choice-group", className].filter(Boolean).join(" ")}
      disabled={disabled}
    >
      <legend>{legend}</legend>
      {options.map((option) => (
        <Radio
          key={option.value}
          name={group}
          value={option.value}
          label={option.label}
          checked={value === option.value}
          disabled={option.disabled}
          onChange={() => onChange(option.value)}
        />
      ))}
    </fieldset>
  );
}
