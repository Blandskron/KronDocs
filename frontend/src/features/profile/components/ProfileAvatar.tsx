import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { Avatar } from "@/shared/ui/kds/Avatar.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { FormSection } from "@/shared/ui/kds/FormSection.tsx";
import { usePrivateAvatar } from "../hooks/usePrivateAvatar.ts";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

export type ProfileAvatarProps = {
  client: MaybeClient;
  path?: string | null;
  /** Nombre del que salen las iniciales cuando no hay foto. */
  name: string;
  disabled: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onRemove: () => void;
};

/** Foto privada del perfil: se guarda al elegirla, aparte del formulario. */
export function ProfileAvatar({
  client,
  path,
  name,
  disabled,
  onUpload,
  onRemove,
}: ProfileAvatarProps) {
  const avatar = usePrivateAvatar(client, path);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadError("Por favor selecciona un archivo de imagen válido.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError("La imagen supera el límite de 5 MiB.");
      return;
    }
    setUploading(true);
    setUploadError("");
    try {
      await onUpload(file);
    } catch (caught) {
      if (mounted.current)
        setUploadError(toError(caught).message || "Error al subir la imagen.");
    } finally {
      if (mounted.current) setUploading(false);
    }
  }

  const error = uploadError || avatar.error;
  return (
    <FormSection
      title="Foto de perfil"
      description="JPG, PNG o WebP sin animación, hasta 5 MiB. Se guarda al subirla y solo se muestra en tu sesión."
      className="profile-avatar"
    >
      <div className="profile-avatar-row">
        <Avatar
          size="large"
          name={name}
          src={avatar.src}
          alt="Foto de perfil"
          onError={avatar.onError}
        />
        <Button
          busy={uploading}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {uploading ? "Subiendo…" : "Subir nueva imagen"}
        </Button>
        <input
          ref={input}
          hidden
          type="file"
          aria-label="Seleccionar foto de perfil"
          accept={ACCEPTED_TYPES.join(",")}
          disabled={uploading || disabled}
          onChange={handleFile}
        />
        <Button
          variant="ghost"
          onClick={onRemove}
          disabled={disabled || uploading || !path}
        >
          Quitar foto
        </Button>
      </div>
      {error && (
        <p role="alert" className="profile-avatar-error">
          {error}
        </p>
      )}
    </FormSection>
  );
}
