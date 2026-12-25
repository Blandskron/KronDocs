import { X } from "lucide-react";
import type { DialogHTMLAttributes, ReactNode, RefObject } from "react";
import { useEffect, useRef } from "react";
import { IconButton } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

export type DialogProps = Omit<
  DialogHTMLAttributes<HTMLDialogElement>,
  "onClose"
> & {
  /** Escape, clic en el fondo o cierre del consumidor. */
  onClose: () => void;
  /** Control que recibe el foco al abrir. Sin él, se usa autofocus o el primero. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Ancho del panel: 560, 850 o 1100 px. Con `size`, compón el contenido con
   * DialogHeader, DialogBody y DialogFooter, que aportan el relleno.
   */
  size?: "medium" | "wide" | "full";
};

const focusable =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo modal sobre `.k-dialog`. El top layer nativo aporta contención de
 * foco, fondo inerte y Escape; el adaptador mantiene el ciclo de Tab, el cierre
 * por clic en el fondo y devuelve el foco al control que lo abrió.
 */
export function Dialog({
  onClose,
  children,
  onClick,
  initialFocusRef,
  size,
  className,
  ...props
}: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null),
    close = useRef(onClose);
  const restore = useRef(
    typeof document !== "undefined" ? document.activeElement : null,
  );
  close.current = onClose;
  useEffect(() => {
    const element = dialog.current,
      previous = restore.current;
    if (!element) return;
    element.showModal();
    initialFocusRef?.current?.focus();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [initialFocusRef]);
  return (
    <dialog
      {...props}
      ref={dialog}
      data-size={size}
      className={["k-dialog", className].filter(Boolean).join(" ")}
      onCancel={(event) => {
        // React propaga el evento al diálogo que lo contiene: solo cierra este.
        event.preventDefault();
        event.stopPropagation();
        close.current?.();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        event.stopPropagation();
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(focusable),
        ].filter((element) => element.getClientRects().length);
        const first = items[0],
          last = items.at(-1);
        if (!first) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.target === event.currentTarget &&
          (event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom)
        )
          close.current?.();
        else onClick?.(event);
      }}
    >
      {children}
    </dialog>
  );
}

export type DialogHeaderProps = {
  title: ReactNode;
  /** Id del encabezado: úsalo en `aria-labelledby` del Dialog. */
  titleId: string;
  /** Línea breve sobre el título que sitúa la acción. */
  eyebrow?: ReactNode;
  /** Botones junto al de cerrar, como descargar. */
  actions?: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  /** Impide cerrar mientras se guarda. */
  busy?: boolean;
};

/** Cabecera fija de un diálogo con `size`: título, acciones y cierre. */
export function DialogHeader({
  title,
  titleId,
  eyebrow,
  actions,
  onClose,
  closeLabel = "Cerrar",
  busy,
}: DialogHeaderProps) {
  return (
    <header className="dialog-header">
      <div className="dialog-heading">
        {eyebrow && <p>{eyebrow}</p>}
        <h2 id={titleId}>{title}</h2>
      </div>
      <div className="dialog-header-actions">
        {actions}
        <IconButton
          variant="ghost"
          aria-label={closeLabel}
          disabled={busy}
          onClick={onClose}
        >
          <Icon icon={X} />
        </IconButton>
      </div>
    </header>
  );
}

export function DialogBody({ children }: { children: ReactNode }) {
  return <div className="dialog-body">{children}</div>;
}

/** Acciones finales, con la principal al final. */
export function DialogFooter({ children }: { children: ReactNode }) {
  return <footer className="dialog-footer">{children}</footer>;
}
