import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { IconButton } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { KdsAlert, type KdsAlertStatus } from "@/shared/ui/kds";

export type ToastInput = {
  message: string;
  status?: KdsAlertStatus;
};

type ToastEntry = Required<ToastInput> & { id: number };

const MAX_VISIBLE = 3;
const DURATION_MS = 6000;

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

/** Devuelve `notify`. Úsalo para confirmar acciones que ya terminaron. */
export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast necesita ToastProvider.");
  return notify;
}

/**
 * Notificaciones globales (extensión FB-01). La región `role="status"` existe
 * desde el inicio para que los lectores anuncien cada aviso, y nunca toma el foco.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const nextId = useRef(0);
  const region = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const notify = useCallback(({ message, status = "info" }: ToastInput) => {
    const id = ++nextId.current;
    // Repetir un aviso lo renueva en lugar de apilarlo.
    setToasts((current) =>
      [
        ...current.filter((toast) => toast.message !== message),
        { id, message, status },
      ].slice(-MAX_VISIBLE),
    );
  }, []);

  const dismiss = useCallback((id: number) => {
    if (region.current?.contains(document.activeElement)) {
      returnFocus.current?.focus();
    }
    setPaused(false);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const content = useMemo(
    () => (
      <ToastContext.Provider value={notify}>{children}</ToastContext.Provider>
    ),
    [notify, children],
  );

  return (
    <>
      {content}
      <div
        ref={region}
        className="kd-toast-region"
        role="status"
        aria-label="Notificaciones"
        aria-atomic="false"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={(event) => {
          setPaused(true);
          const from = event.relatedTarget;
          if (
            from instanceof HTMLElement &&
            !event.currentTarget.contains(from)
          )
            returnFocus.current = from;
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setPaused(false);
        }}
      >
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            toast={toast}
            paused={paused}
            onDismiss={dismiss}
          />
        ))}
      </div>
    </>
  );
}

function ToastItem({
  toast,
  paused,
  onDismiss,
}: {
  toast: ToastEntry;
  paused: boolean;
  onDismiss: (id: number) => void;
}) {
  const { id, message, status } = toast;
  // Los avisos que piden atención permanecen hasta que la persona los cierra.
  const persistent = status === "error" || status === "warning";

  useEffect(() => {
    if (paused || persistent) return;
    const timer = window.setTimeout(() => onDismiss(id), DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [id, paused, persistent, onDismiss]);

  return (
    <KdsAlert className="kd-toast" status={status}>
      <div className="alert-body">{message}</div>
      <IconButton
        variant="ghost"
        aria-label={`Cerrar aviso: ${message}`}
        onClick={() => onDismiss(id)}
      >
        <Icon icon={X} size="compact" />
      </IconButton>
    </KdsAlert>
  );
}
