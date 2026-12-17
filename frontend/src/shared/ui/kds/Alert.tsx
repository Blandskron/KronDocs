import { forwardRef, type ReactNode } from "react";
import { KdsAlert, type KdsAlertProps } from "./index";

export type InlineAlertProps = Omit<KdsAlertProps, "role" | "title"> & {
  /** Título breve en negrita antes del mensaje. */
  title?: ReactNode;
  /** Acción opcional (por ejemplo un Button) alineada al final. */
  action?: ReactNode;
  /**
   * `true` usa role="alert": interrumpe al lector de pantalla. Resérvalo para
   * errores que bloquean lo que la persona intenta hacer ahora. Por defecto
   * role="status", que se anuncia sin interrumpir.
   */
  urgent?: boolean;
};

/** Mensaje en línea sobre `.k-alert` con tono y rol accesibles. */
export const InlineAlert = forwardRef<HTMLDivElement, InlineAlertProps>(
  function InlineAlert(
    { title, action, urgent = false, children, ...props },
    ref,
  ) {
    return (
      <KdsAlert {...props} ref={ref} role={urgent ? "alert" : "status"}>
        <div className="alert-body">
          {title ? <strong className="alert-title">{title}</strong> : null}
          {children}
        </div>
        {action ? <div className="alert-action">{action}</div> : null}
      </KdsAlert>
    );
  },
);
