import type { ReactEventHandler } from "react";

export type AvatarProps = {
  /** Nombre del que salen las iniciales cuando no hay imagen. */
  name: string;
  src?: string | null;
  /** Texto alternativo de la imagen. Vacío si el nombre ya está al lado. */
  alt?: string;
  size?: "default" | "large";
  onError?: ReactEventHandler<HTMLImageElement>;
};

const initialsOf = (name: string) =>
  (name.trim() || "U")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

/** Imagen o iniciales sobre `.k-avatar`. Las iniciales son decorativas. */
export function Avatar({
  name,
  src,
  alt = "",
  size = "default",
  onError,
}: AvatarProps) {
  return (
    <span className="k-avatar" data-size={size}>
      {src ? (
        <img src={src} alt={alt} onError={onError} />
      ) : (
        <span aria-hidden="true">{initialsOf(name)}</span>
      )}
    </span>
  );
}
