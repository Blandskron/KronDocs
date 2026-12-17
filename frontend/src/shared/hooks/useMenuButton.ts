import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

/**
 * Patrón APG Menu Button sin presentación.
 * https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/
 *
 * - Botón: Enter, Espacio o ↓ abren y enfocan el primer ítem; ↑ abre en el último.
 * - Menú: ↑/↓ con ciclo, Inicio/Fin, búsqueda por la primera letra.
 * - Escape cierra y devuelve el foco al botón; Tab cierra y deja seguir el foco.
 * - Elegir un ítem cierra el menú y devuelve el foco al botón.
 * - Un clic fuera cierra sin mover el foco.
 *
 * Al abrirse mide el menú antes de pintarlo: se abre hacia arriba si abajo no
 * cabe y arriba hay más espacio, y se alinea al inicio del botón si al final
 * se saldría del viewport.
 */
export type MenuPlacement = "bottom" | "top";
export type MenuAlign = "end" | "start";

const VIEWPORT_MARGIN = 8;

export function useMenuButton({
  itemCount,
  getItemText,
  isItemDisabled,
  onSelect,
}: {
  itemCount: number;
  /** Texto de cada ítem para la búsqueda por letra. */
  getItemText: (index: number) => string;
  isItemDisabled?: (index: number) => boolean;
  onSelect: (index: number) => void;
}) {
  const id = useId();
  const triggerId = `${id}-trigger`;
  const menuId = `${id}-menu`;
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement>("bottom");
  const [align, setAlign] = useState<MenuAlign>("end");
  const [pendingFocus, setPendingFocus] = useState<"first" | "last" | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusItem = useCallback((index: number) => {
    itemRefs.current[index]?.focus();
  }, []);

  const openMenu = useCallback((focus: "first" | "last") => {
    setPlacement("bottom");
    setAlign("end");
    setPendingFocus(focus);
    setOpen(true);
  }, []);

  // Mide con la posición por defecto y corrige antes de pintar.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!open || !menu || !trigger) return;
    const box = menu.getBoundingClientRect();
    const anchor = trigger.getBoundingClientRect();
    const below = window.innerHeight - anchor.bottom;
    if (box.bottom > window.innerHeight - VIEWPORT_MARGIN && anchor.top > below)
      setPlacement("top");
    if (box.left < VIEWPORT_MARGIN) setAlign("start");
  }, [open]);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setPendingFocus(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // El foco se mueve cuando los ítems ya están montados.
  useEffect(() => {
    if (!open || !pendingFocus || itemCount === 0) return;
    focusItem(pendingFocus === "first" ? 0 : itemCount - 1);
    setPendingFocus(null);
  }, [open, pendingFocus, itemCount, focusItem]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      )
        close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  const currentIndex = () =>
    itemRefs.current.findIndex((item) => item === document.activeElement);

  const triggerProps = {
    id: triggerId,
    ref: triggerRef,
    "aria-haspopup": "menu" as const,
    "aria-expanded": open,
    "aria-controls": open ? menuId : undefined,
    // Clic, Enter y Espacio abren y enfocan el primer ítem; con el menú abierto lo cierran.
    onClick: () => {
      if (open) close(false);
      else openMenu("first");
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openMenu("first");
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        openMenu("last");
      }
    },
  };

  const menuProps = {
    id: menuId,
    ref: menuRef,
    role: "menu" as const,
    "aria-labelledby": triggerId,
    "data-placement": placement,
    "data-align": align,
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const index = currentIndex();
      const last = itemCount - 1;
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          focusItem(index >= last ? 0 : index + 1);
          break;
        case "ArrowUp":
          event.preventDefault();
          focusItem(index <= 0 ? last : index - 1);
          break;
        case "Home":
        case "PageUp":
          event.preventDefault();
          focusItem(0);
          break;
        case "End":
        case "PageDown":
          event.preventDefault();
          focusItem(last);
          break;
        case "Escape":
          event.preventDefault();
          event.stopPropagation();
          close(true);
          break;
        case "Tab":
          close(false);
          break;
        default:
          if (
            event.key.length === 1 &&
            /\S/.test(event.key) &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
          ) {
            const letter = event.key.toLocaleLowerCase("es");
            for (let step = 1; step <= itemCount; step += 1) {
              const candidate = (index + step) % itemCount;
              if (
                getItemText(candidate)
                  .trim()
                  .toLocaleLowerCase("es")
                  .startsWith(letter)
              ) {
                focusItem(candidate);
                break;
              }
            }
          }
      }
    },
  };

  const getItemProps = (index: number) => {
    const disabled = isItemDisabled?.(index) ?? false;
    return {
      ref: (element: HTMLButtonElement | null) => {
        itemRefs.current[index] = element;
      },
      role: "menuitem" as const,
      tabIndex: -1,
      // Deshabilitado sigue enfocable para que las flechas lo anuncien (APG).
      "aria-disabled": disabled || undefined,
      onClick: () => {
        if (disabled) return;
        close(true);
        onSelect(index);
      },
    };
  };

  return {
    open,
    placement,
    align,
    triggerProps,
    menuProps,
    getItemProps,
    close,
  };
}
