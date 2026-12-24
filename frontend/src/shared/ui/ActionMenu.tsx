import { MoreVertical, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useMenuButton } from "@/shared/hooks/useMenuButton.ts";
import { IconButton } from "@/shared/ui/kds/Button.tsx";

export type ActionMenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  /** Acción destructiva: se muestra con el tono de error. Confirma aparte si no se puede deshacer. */
  danger?: boolean;
};

export type ActionMenuTriggerProps = ReturnType<
  typeof useMenuButton
>["triggerProps"];

export type ActionMenuProps = {
  items: ActionMenuItem[];
  className?: string;
} & (
  | {
      /** Nombre accesible del botón; incluye el objeto: «Acciones de Contrato.pdf». */
      label: string;
      icon?: LucideIcon;
      trigger?: never;
    }
  | {
      /** Botón propio con nombre accesible. Debe recibir todas las propiedades. */
      trigger: (props: ActionMenuTriggerProps) => ReactNode;
      label?: never;
      icon?: never;
    }
);

/**
 * Menú de acciones (patrón APG Menu Button). Extensión FB-13 hasta que KDS
 * publique `k-menu`; la elevación usa `--kd-shadow-overlay` (FB-06).
 */
export function ActionMenu({
  label,
  items,
  icon: TriggerIcon = MoreVertical,
  trigger,
  className,
}: ActionMenuProps) {
  const { open, triggerProps, menuProps, getItemProps } = useMenuButton({
    itemCount: items.length,
    getItemText: (index) => items[index].label,
    isItemDisabled: (index) => Boolean(items[index].disabled),
    onSelect: (index) => items[index].onSelect(),
  });

  return (
    <div className={["action-menu", className].filter(Boolean).join(" ")}>
      {trigger ? (
        trigger(triggerProps)
      ) : (
        <IconButton {...triggerProps} variant="ghost" aria-label={label}>
          <TriggerIcon size={18} aria-hidden="true" />
        </IconButton>
      )}
      {open && (
        <div {...menuProps} className="action-menu-list">
          {items.map((item, index) => {
            const ItemIcon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="action-menu-item"
                data-danger={item.danger || undefined}
                {...getItemProps(index)}
              >
                {ItemIcon ? <ItemIcon size={16} aria-hidden="true" /> : null}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
