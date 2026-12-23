import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";

export type TooltipProps = {
  /** Texto breve y complementario. No sustituye al nombre del control. */
  content: string;
  /** Un único control enfocable. */
  children: ReactElement<{ "aria-describedby"?: string }>;
};

/** Espacio mínimo, en px, para abrir por encima del control. */
const MIN_SPACE = 48;

/**
 * Descripción emergente (extensión FB-12, equivalente React de `data-k-tip`).
 * Aparece con puntero o foco de teclado, permite pasar el puntero por encima
 * y se cierra con Escape (WCAG 1.4.13).
 */
export function Tooltip({ content, children }: TooltipProps) {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"top" | "bottom">("top");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Un Escape cierra solo la capa superior, no el diálogo que la contiene.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const show = () => {
    const top = root.current?.getBoundingClientRect().top ?? MIN_SPACE;
    setPlacement(top < MIN_SPACE ? "bottom" : "top");
    setOpen(true);
  };

  return (
    <span
      ref={root}
      className="kd-tooltip"
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") show();
      }}
      onPointerLeave={() => setOpen(false)}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) show();
      }}
      onBlur={() => setOpen(false)}
    >
      {cloneElement(children, {
        "aria-describedby": [children.props["aria-describedby"], id]
          .filter(Boolean)
          .join(" "),
      })}
      <span
        id={id}
        role="tooltip"
        className="kd-tooltip__content"
        data-placement={placement}
        hidden={!open}
      >
        {content}
      </span>
    </span>
  );
}
