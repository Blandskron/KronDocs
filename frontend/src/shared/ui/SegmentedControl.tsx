import type { LucideIcon } from "lucide-react";
import { Icon } from "@/shared/ui/kds/Icon.tsx";

export type SegmentedOption<Value extends string> = {
  value: Value;
  label: string;
  icon?: LucideIcon;
};

export type SegmentedControlProps<Value extends string> = {
  /** Nombre accesible del grupo: «Preferencia de tema». */
  label: string;
  options: ReadonlyArray<SegmentedOption<Value>>;
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  /** Muestra solo el icono; `label` queda como nombre y ayuda al pasar el ratón. */
  iconOnly?: boolean;
  className?: string;
};

/**
 * Elección inmediata entre pocas opciones visibles. Extensión FB-09 hasta que
 * KDS publique `k-segmented`. No sirve para pestañas ni para formularios.
 */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  iconOnly = false,
  className,
}: SegmentedControlProps<Value>) {
  return (
    <div
      className={["segmented", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="segmented-option"
          aria-pressed={option.value === value}
          disabled={disabled}
          aria-label={iconOnly ? option.label : undefined}
          title={iconOnly ? option.label : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon icon={option.icon} size="compact" />}
          {!iconOnly && <span>{option.label}</span>}
        </button>
      ))}
    </div>
  );
}
